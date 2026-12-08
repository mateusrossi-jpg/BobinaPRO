import Dexie, { type EntityTable } from 'dexie';
import type { MotorSpec } from '../types/motor';

export interface LocalMotorRecord extends MotorSpec {
  syncedToCloud?: boolean;
  submissionId?: string;
}

export interface PinnedDriveBook {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  pinnedAt: string;
}

class BobinaProLocalDb extends Dexie {
  localMotors!: EntityTable<LocalMotorRecord, 'id'>;
  cachedValidatedMotors!: EntityTable<MotorSpec, 'id'>;
  referenceBooks!: EntityTable<PinnedDriveBook, 'id'>;

  constructor() {
    super('BobinaProWorkshopDB');
    this.version(1).stores({
      localMotors: 'id, brand, model, frame, powerCv, poles, phaseType, updatedAt',
      cachedValidatedMotors: 'id, brand, model, frame, powerCv, poles, phaseType',
    });
    this.version(2).stores({
      localMotors: 'id, brand, model, frame, powerCv, poles, phaseType, updatedAt',
      cachedValidatedMotors: 'id, brand, model, frame, powerCv, poles, phaseType',
      referenceBooks: 'id, name, pinnedAt',
    });
  }
}

export const localDb = new BobinaProLocalDb();
