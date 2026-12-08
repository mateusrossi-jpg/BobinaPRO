import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const ALLOWED_DRIVE_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.google-apps.document',
  'text/plain',
]);
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const AI_RATE_LIMIT_MAX = 15;
const AI_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const AI_RATE_LIMIT_MAX_BUCKETS = 2000;

function logSanitizedError(context: string, err: unknown): void {
  const apiKey = process.env.GEMINI_API_KEY;
  let text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  if (apiKey) {
    text = text.split(apiKey).join('[REDACTED_KEY]');
  }
  text = text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [REDACTED_TOKEN]');
  console.error(`[${context}]`, text);
}

function getClientIp(req: Request): string {
  // Always rely on Express req.ip resolved via app.set('trust proxy', 1); never parse X-Forwarded-For manually.
  const raw = req.ip || req.socket.remoteAddress || 'unknown';
  return raw.replace(/^::ffff:/, '').slice(0, 64);
}

function createAiRateLimiter(maxRequests: number, windowMs: number, maxBuckets: number) {
  const buckets = new Map<string, number[]>();

  const pruneStaleBuckets = (now: number) => {
    const cutoff = now - windowMs;
    for (const [ip, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        buckets.delete(ip);
      } else {
        buckets.set(ip, fresh);
      }
    }
  };

  const enforceBucketCap = (now: number) => {
    if (buckets.size < maxBuckets) return;
    pruneStaleBuckets(now);
    while (buckets.size >= maxBuckets) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  };

  const cleanupTimer = setInterval(() => {
    pruneStaleBuckets(Date.now());
  }, 5 * 60 * 1000);
  cleanupTimer.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const ip = getClientIp(req);

    const existing = buckets.get(ip);
    const recent = existing ? existing.filter((ts) => ts > cutoff) : [];

    if (recent.length >= maxRequests) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error:
          'Limite de solicitações de análise atingido (máx. 15 a cada 15 minutos). Aguarde alguns minutos ou cadastre os dados manualmente.',
      });
      return;
    }

    if (existing) {
      // Refresh key order so the Map behaves as an LRU cache for eviction under attack
      buckets.delete(ip);
    } else {
      enforceBucketCap(now);
    }

    recent.push(now);
    buckets.set(ip, recent);
    next();
  };
}

const aiRateLimiter = createAiRateLimiter(
  AI_RATE_LIMIT_MAX,
  AI_RATE_LIMIT_WINDOW_MS,
  AI_RATE_LIMIT_MAX_BUCKETS
);

type ImageValidationResult =
  | { ok: true; mimeType: string; cleanBase64: string }
  | { ok: false; status: number; error: string };

function validateImagePayload(
  imageBase64: unknown,
  declaredMimeType: unknown
): ImageValidationResult {
  if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
    return { ok: false, status: 400, error: 'Imagem da placa não enviada.' };
  }

  let dataUrlMime: string | null = null;
  let cleanBase64 = imageBase64.trim();

  if (cleanBase64.startsWith('data:')) {
    const match = cleanBase64.match(/^data:([^;]+);base64,(.+)$/s);
    if (!match) {
      return {
        ok: false,
        status: 400,
        error: 'Formato de imagem em base64 inválido.',
      };
    }
    dataUrlMime = match[1].trim().toLowerCase();
    cleanBase64 = match[2].trim();
  }

  const normalizedDeclaredMime =
    typeof declaredMimeType === 'string' && declaredMimeType.trim()
      ? declaredMimeType.trim().toLowerCase()
      : null;

  const effectiveMime = normalizedDeclaredMime || dataUrlMime;
  if (!effectiveMime || !ALLOWED_IMAGE_MIME_TYPES.has(effectiveMime)) {
    return {
      ok: false,
      status: 415,
      error: 'Tipo de imagem não suportado. Envie apenas JPG (image/jpeg), PNG (image/png) ou WebP (image/webp).',
    };
  }

  if (dataUrlMime && !ALLOWED_IMAGE_MIME_TYPES.has(dataUrlMime)) {
    return {
      ok: false,
      status: 415,
      error: 'Tipo de imagem não suportado. Envie apenas JPG, PNG ou WebP.',
    };
  }

  if (dataUrlMime && normalizedDeclaredMime && dataUrlMime !== normalizedDeclaredMime) {
    return {
      ok: false,
      status: 400,
      error: 'O tipo MIME informado não corresponde ao cabeçalho da imagem enviada.',
    };
  }

  cleanBase64 = cleanBase64.replace(/\s+/g, '');
  if (!cleanBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    return {
      ok: false,
      status: 400,
      error: 'Conteúdo base64 da imagem inválido.',
    };
  }

  const padding = cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor((cleanBase64.length * 3) / 4) - padding;
  if (decodedBytes <= 0) {
    return { ok: false, status: 400, error: 'Arquivo de imagem vazio.' };
  }
  if (decodedBytes > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'A imagem excede o limite máximo de 6 MB. Reduza a resolução e tente novamente.',
    };
  }

  return { ok: true, mimeType: effectiveMime, cleanBase64 };
}

function sanitizeNameplateOcrOutput(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;

  const cleanStr = (v: unknown, maxLen: number): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const trimmed = v.trim();
    return trimmed ? trimmed.slice(0, maxLen) : undefined;
  };
  const cleanPositiveNum = (v: unknown, maxVal: number): number | null => {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) && n > 0 && n <= maxVal ? n : null;
  };
  const cleanIntRange = (v: unknown, min: number, max: number): number | null => {
    const n = typeof v === 'number' ? Math.round(v) : Math.round(Number(v));
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };

  const polesVal = cleanIntRange(obj.poles, 2, 24);
  const validPoles = polesVal !== null && polesVal % 2 === 0 ? polesVal : null;
  const freqVal = obj.frequencyHz === 50 || obj.frequencyHz === 60 ? obj.frequencyHz : null;
  const phaseVal =
    obj.phaseType === 'trifasico' || obj.phaseType === 'monofasico'
      ? obj.phaseType
      : null;
  const leadsNum = cleanIntRange(obj.leadsCount, 3, 12);
  const validLeads =
    leadsNum !== null && [3, 4, 6, 9, 12].includes(leadsNum) ? leadsNum : null;

  // Strictly return ONLY nameplate fields; internal stator winding fields are never populated from a nameplate photo
  return {
    brand: cleanStr(obj.brand, 80),
    model: cleanStr(obj.model, 100),
    frame: cleanStr(obj.frame, 40),
    powerCv: cleanPositiveNum(obj.powerCv, 5000),
    powerKw: cleanPositiveNum(obj.powerKw, 5000),
    poles: validPoles,
    rpm: cleanIntRange(obj.rpm, 100, 10000),
    frequencyHz: freqVal,
    phaseType: phaseVal,
    voltage: cleanStr(obj.voltage, 60),
    currentA: cleanStr(obj.currentA, 60),
    leadsCount: validLeads,
    insulationClass: cleanStr(obj.insulationClass, 20),
    confidenceNote: cleanStr(obj.confidenceNote, 400),
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.post('/api/ocr-nameplate', aiRateLimiter, async (req, res) => {
  try {
    const { imageBase64, mimeType } = (req.body ?? {}) as {
      imageBase64?: unknown;
      mimeType?: unknown;
    };

    const imageCheck = validateImagePayload(imageBase64, mimeType);
    if (!imageCheck.ok) {
      res.status(imageCheck.status).json({ error: imageCheck.error });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Serviço de leitura por visão não configurado neste ambiente. Insira os dados manualmente.',
      });
      return;
    }

    const prompt = [
      'Você é um especialista sênior em motores elétricos industriais e rebobinamento no Brasil (normas ABNT/IEC/NEMA).',
      'Analise a foto da placa de identificação (nameplate) deste motor elétrico e extraia EXCLUSIVAMENTE os dados realmente visíveis na imagem com máxima precisão.',
      'Regras obrigatórias de extração:',
      '- Se a rotação (RPM) for visível na placa e os polos não estiverem explícitos, deduza apenas o número de polos padrão pela velocidade síncrona: em 60Hz (~3400-3600 RPM = 2 polos, ~1680-1800 RPM = 4 polos, ~1100-1200 RPM = 6 polos, ~840-900 RPM = 8 polos); em 50Hz (~2800-3000 = 2, ~1400-1500 = 4, ~920-1000 = 6).',
      '- Normalize o fabricante (ex: WEG, Eberle, Siemens, Kohlbach, Voges, Nova, Schneider, Marathon, SEW).',
      '- Para phaseType use exatamente "trifasico" (3~, 3 fases, 3PH) ou "monofasico" (1~, 1 fase, 1PH).',
      '- Para carcaça (frame), extraia o código IEC/ABNT ou NEMA (ex: "90S", "100L", "112M", "132S", "160M", "56", "71", "80").',
      '- Se houver diagrama de ligação na placa indicando quantidade de pontas/cabos, informe leadsCount (3, 4, 6, 9 ou 12).',
      '- Se um campo estiver ilegível ou ausente na foto, retorne null ou string vazia. Nunca chute dados ilegíveis.',
      'REGRA CRÍTICA ANTI-ALUCINAÇÃO (SEGURANÇA DE OFICINA):',
      '- Uma placa metálica de identificação de motor elétrico NUNCA contém dados internos de bobinagem do estator (slots/ranhuras, pitch/passo, turnsPerCoil/espiras, wireAwg/fio AWG, wireMm/diâmetro do fio, auxPitch, auxTurns, auxWireAwg).',
      '- É ESTRITAMENTE PROIBIDO chutar, estimar ou inventar ranhuras, passo, espiras ou bitola de fio a partir de CV, carcaça ou polos.',
      '- Retorne null para TODOS os campos internos de bobinagem (slots, pitch, turnsPerCoil, wireAwg, wireMm, auxPitch, auxTurns, auxWireAwg), exceto se a foto for claramente uma ficha técnica ou caderno de rebobinagem escrito contendo explicitamente esses números na imagem.',
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: imageCheck.mimeType,
              data: imageCheck.cleanBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            brand: { type: Type.STRING, description: 'Fabricante do motor visível na placa' },
            model: { type: Type.STRING, description: 'Modelo ou linha visível na placa' },
            frame: { type: Type.STRING, description: 'Carcaça visível na placa (ex: 112M)' },
            powerCv: { type: Type.NUMBER, description: 'Potência em CV ou HP visível na placa' },
            powerKw: { type: Type.NUMBER, description: 'Potência em kW visível na placa' },
            poles: { type: Type.INTEGER, description: 'Número de polos (2, 4, 6, 8)' },
            rpm: { type: Type.INTEGER, description: 'Rotação nominal em RPM visível na placa' },
            frequencyHz: { type: Type.INTEGER, description: 'Frequência (50 ou 60 Hz)' },
            phaseType: {
              type: Type.STRING,
              description: 'trifasico ou monofasico',
            },
            voltage: { type: Type.STRING, description: 'Tensão nominal visível na placa (ex: 220/380V)' },
            currentA: { type: Type.STRING, description: 'Corrente nominal visível na placa (ex: 13.4/7.7A)' },
            leadsCount: { type: Type.INTEGER, description: 'Quantidade de pontas (3, 4, 6, 9, 12)' },
            insulationClass: { type: Type.STRING, description: 'Classe de isolação (B, F, H)' },
            slots: {
              type: Type.INTEGER,
              nullable: true,
              description: 'Sempre null em placas metálicas; preencher apenas se escrito literalmente em ficha/caderno de bobinagem.',
            },
            pitch: {
              type: Type.STRING,
              nullable: true,
              description: 'Sempre null em placas metálicas; preencher apenas se escrito literalmente em ficha/caderno de bobinagem.',
            },
            turnsPerCoil: {
              type: Type.STRING,
              nullable: true,
              description: 'Sempre null em placas metálicas; preencher apenas se escrito literalmente em ficha/caderno de bobinagem.',
            },
            wireAwg: {
              type: Type.STRING,
              nullable: true,
              description: 'Sempre null em placas metálicas; preencher apenas se escrito literalmente em ficha/caderno de bobinagem.',
            },
            wireMm: {
              type: Type.STRING,
              nullable: true,
              description: 'Sempre null em placas metálicas; preencher apenas se escrito literalmente em ficha/caderno de bobinagem.',
            },
            auxPitch: {
              type: Type.STRING,
              nullable: true,
              description: 'Sempre null em placas metálicas; preencher apenas se escrito literalmente em ficha/caderno de bobinagem.',
            },
            auxTurns: {
              type: Type.STRING,
              nullable: true,
              description: 'Sempre null em placas metálicas; preencher apenas se escrito literalmente em ficha/caderno de bobinagem.',
            },
            auxWireAwg: {
              type: Type.STRING,
              nullable: true,
              description: 'Sempre null em placas metálicas; preencher apenas se escrito literalmente em ficha/caderno de bobinagem.',
            },
            confidenceNote: {
              type: Type.STRING,
              description: 'Resumo curto em português do que foi lido na placa e eventuais campos com baixa nitidez.',
            },
          },
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText);
    const extracted = sanitizeNameplateOcrOutput(parsed);
    res.json({ ok: true, extracted });
  } catch (err) {
    logSanitizedError('api/ocr-nameplate', err);
    res.status(500).json({
      error:
        'Não foi possível processar a imagem da placa no momento. Tente novamente com uma foto mais nítida ou informe os dados manualmente.',
    });
  }
});

app.get('/api/drive/files', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token do Google Drive ausente. Conecte sua conta Google.' });
      return;
    }

    const search =
      typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const escaped = search.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const mimeFilter =
      "(mimeType = 'application/pdf' or mimeType = 'application/vnd.google-apps.document' or mimeType = 'text/plain')";
    const qParts = ['trashed = false', mimeFilter];
    if (escaped) {
      qParts.push(`name contains '${escaped}'`);
    }

    const params = new URLSearchParams({
      q: qParts.join(' and '),
      pageSize: '30',
      orderBy: 'modifiedTime desc',
      fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink)',
    });

    const driveRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
      {
        headers: { Authorization: authHeader },
      }
    );

    const data = await driveRes.json();
    if (!driveRes.ok) {
      logSanitizedError(
        'api/drive/files',
        `HTTP ${driveRes.status}: ${data?.error?.message || 'Drive API error'}`
      );
      const clientStatus = driveRes.status === 401 || driveRes.status === 403 ? driveRes.status : 502;
      res.status(clientStatus).json({
        error:
          clientStatus === 401 || clientStatus === 403
            ? 'Sessão do Google Drive expirada ou sem permissão. Reconecte sua conta Google.'
            : 'Não foi possível listar os arquivos do Google Drive no momento.',
      });
      return;
    }

    res.json({ files: data.files || [] });
  } catch (err) {
    logSanitizedError('api/drive/files', err);
    res.status(500).json({ error: 'Falha ao consultar o Google Drive.' });
  }
});

app.post('/api/drive/analyze-book', aiRateLimiter, async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token do Google Drive ausente. Conecte sua conta Google.' });
      return;
    }

    const { fileId, fileName, mimeType, query: userQuery } = (req.body ?? {}) as {
      fileId?: unknown;
      fileName?: unknown;
      mimeType?: unknown;
      query?: unknown;
    };

    if (typeof fileId !== 'string' || !/^[a-zA-Z0-9_-]{5,128}$/.test(fileId)) {
      res.status(400).json({ error: 'Identificador de arquivo do Google Drive inválido.' });
      return;
    }

    const normalizedMime =
      typeof mimeType === 'string' && mimeType.trim()
        ? mimeType.trim().toLowerCase()
        : 'application/pdf';
    if (!ALLOWED_DRIVE_MIME_TYPES.has(normalizedMime)) {
      res.status(415).json({
        error: 'Tipo de documento não suportado. Selecione um arquivo PDF, Google Docs ou TXT.',
      });
      return;
    }

    const safeFileName =
      typeof fileName === 'string' && fileName.trim()
        ? fileName.trim().slice(0, 200)
        : 'Manual Técnico';
    const safeUserQuery =
      typeof userQuery === 'string' ? userQuery.trim().slice(0, 300) : '';

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Serviço de análise de documentos não configurado neste ambiente.',
      });
      return;
    }

    const isGoogleDoc = normalizedMime === 'application/vnd.google-apps.document';
    const downloadUrl = isGoogleDoc
      ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}/export?mimeType=application/pdf`
      : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}?alt=media`;

    const fileRes = await fetch(downloadUrl, {
      headers: { Authorization: authHeader },
    });

    if (!fileRes.ok) {
      const errText = await fileRes.text().catch(() => '');
      logSanitizedError(
        'api/drive/analyze-book download',
        `HTTP ${fileRes.status}: ${errText.slice(0, 200)}`
      );
      const clientStatus = fileRes.status === 401 || fileRes.status === 403 ? fileRes.status : 502;
      res.status(clientStatus).json({
        error:
          clientStatus === 401 || clientStatus === 403
            ? 'Sem permissão para acessar este arquivo no Google Drive. Reconecte sua conta Google.'
            : 'Não foi possível baixar o documento selecionado do Google Drive.',
      });
      return;
    }

    const arrayBuf = await fileRes.arrayBuffer();
    const byteLength = arrayBuf.byteLength;
    const effectiveMime =
      isGoogleDoc || normalizedMime === 'application/pdf'
        ? 'application/pdf'
        : normalizedMime;

    if (byteLength > 48 * 1024 * 1024) {
      res.status(413).json({
        error: 'O arquivo ultrapassa 48 MB. Divida o manual em capítulos menores para análise automática.',
      });
      return;
    }

    let documentPart:
      | { inlineData: { mimeType: string; data: string } }
      | { fileData: { fileUri: string; mimeType: string } };

    let uploadedFileName: string | undefined;

    if (byteLength <= 15 * 1024 * 1024) {
      const base64 = Buffer.from(arrayBuf).toString('base64');
      documentPart = {
        inlineData: {
          mimeType: effectiveMime,
          data: base64,
        },
      };
    } else {
      const blob = new Blob([arrayBuf], { type: effectiveMime });
      const uploaded = await ai.files.upload({
        file: blob,
        config: { mimeType: effectiveMime, displayName: safeFileName },
      });
      uploadedFileName = uploaded.name;
      documentPart = {
        fileData: {
          fileUri: uploaded.uri!,
          mimeType: uploaded.mimeType || effectiveMime,
        },
      };
    }

    const focusInstruction = safeUserQuery
      ? `O técnico está consultando especificamente: "${safeUserQuery}". Priorize localizar este motor, tabela de bobinagem ou esquema de fechamento no livro.`
      : 'Faça um levantamento das principais tabelas e dados de rebobinamento de motores elétricos presentes neste livro de referência.';

    const prompt = [
      'Você é um engenheiro especialista em rebobinamento de motores elétricos analisando um livro/manual técnico do Google Drive do usuário.',
      `Livro: "${safeFileName}"`,
      focusInstruction,
      'Retorne um JSON estruturado contendo:',
      '1) "summary": Explicação técnica clara em português respondendo à consulta do técnico, citando capítulos, páginas ou regras de fechamento encontradas no livro.',
      '2) "extractedMotors": Lista de até 8 motores encontrados nas tabelas do livro com os dados disponíveis (brand, model, frame, powerCv, powerKw, poles, rpm, frequencyHz, phaseType ["trifasico" ou "monofasico"], voltage, currentA, slots, coreLengthMm, boreDiameterMm, windingType, pitch, turnsPerCoil, wireAwg, wireMm, groupsPerPhase, coilsPerGroup, internalConnection, leadsCount [3, 4, 6, 9 ou 12], insulationClass, auxPitch, auxTurns, auxWireAwg, capacitorSpec, notes, pageRef).',
      'Importante: extraia apenas dados realmente presentes no documento; não invente valores ausentes (use defaults razoáveis apenas para campos estruturais se o livro indicar claramente, como frequencyHz=60 ou leadsCount=6, e deixe explicado em notes/pageRef).',
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [documentPart, { text: prompt }],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Resposta técnica e resumo das referências encontradas no livro.',
              },
              extractedMotors: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    brand: { type: Type.STRING },
                    model: { type: Type.STRING },
                    frame: { type: Type.STRING },
                    powerCv: { type: Type.NUMBER },
                    powerKw: { type: Type.NUMBER },
                    poles: { type: Type.INTEGER },
                    rpm: { type: Type.INTEGER },
                    frequencyHz: { type: Type.INTEGER },
                    phaseType: { type: Type.STRING },
                    voltage: { type: Type.STRING },
                    currentA: { type: Type.STRING },
                    slots: { type: Type.INTEGER },
                    coreLengthMm: { type: Type.NUMBER },
                    boreDiameterMm: { type: Type.NUMBER },
                    windingType: { type: Type.STRING },
                    pitch: { type: Type.STRING },
                    turnsPerCoil: { type: Type.STRING },
                    wireAwg: { type: Type.STRING },
                    wireMm: { type: Type.STRING },
                    groupsPerPhase: { type: Type.INTEGER },
                    coilsPerGroup: { type: Type.INTEGER },
                    internalConnection: { type: Type.STRING },
                    leadsCount: { type: Type.INTEGER },
                    insulationClass: { type: Type.STRING },
                    auxPitch: { type: Type.STRING },
                    auxTurns: { type: Type.STRING },
                    auxWireAwg: { type: Type.STRING },
                    capacitorSpec: { type: Type.STRING },
                    notes: { type: Type.STRING },
                    pageRef: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        ok: true,
        summary: parsed.summary || '',
        extractedMotors: Array.isArray(parsed.extractedMotors) ? parsed.extractedMotors : [],
      });
    } finally {
      if (uploadedFileName) {
        ai.files.delete({ name: uploadedFileName }).catch(() => {});
      }
    }
  } catch (err) {
    logSanitizedError('api/drive/analyze-book', err);
    res.status(500).json({
      error: 'Não foi possível analisar o livro selecionado no momento. Tente novamente.',
    });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (!err) {
    next();
    return;
  }
  const typedErr = err as { type?: string; status?: number };
  if (typedErr.type === 'entity.too.large' || typedErr.status === 413) {
    res.status(413).json({
      error: 'A imagem ou requisição excede o limite máximo permitido de 6 MB.',
    });
    return;
  }
  if (typedErr.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    res.status(400).json({
      error: 'Corpo da requisição JSON inválido.',
    });
    return;
  }
  logSanitizedError('express-error-handler', err);
  res.status(500).json({
    error: 'Erro interno ao processar a solicitação.',
  });
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BobinaPro server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
