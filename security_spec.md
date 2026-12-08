# Security Specification — BobinaPro Firestore Rules

## 1. Data Invariants
1. A document in `/validated_motors/{motorId}` must have `status == 'validated'` and can only be created, updated, or deleted by a verified admin (`isAdmin()`).
2. A document in `/motor_submissions/{submissionId}` must always have `authorId == request.auth.uid` on creation, `status == 'pending'` on creation, and `createdAt == request.time`, `updatedAt == request.time`.
3. Non-admin technicians can only read or list `/motor_submissions` where `resource.data.authorId == request.auth.uid`. Admins can list and review all submissions.
4. Once a submission transitions to a terminal state (`approved` or `rejected`), non-admin users cannot modify or delete it.
5. Private motors in `/users/{userId}/local_motors/{motorId}` can only be read, listed, created, updated, or deleted by `userId` (`request.auth.uid == userId`) with `ownerId == userId`.
6. No PII (emails, phone numbers, addresses) is stored in any publicly readable or shared collection.
7. Every string field has strict `.size()` bounds and every document enforces strict `keys().hasAll(...)` + `keys().hasOnly(...)` allowlists.

## 2. "Dirty Dozen" Adversarial Test Payloads
1. **Unauthenticated Write to Validated Catalog**: Anonymous write to `/validated_motors/weg_w22_5cv` -> `PERMISSION_DENIED`.
2. **Non-Admin Privilege Escalation**: Signed-in non-admin tries to create `/validated_motors/fake_motor` -> `PERMISSION_DENIED`.
3. **Self-Approved Submission**: Technician submits `/motor_submissions/sub_1` with `status: 'approved'` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Submission**: Technician A creates `/motor_submissions/sub_2` with `authorId: 'victim_uid'` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: Technician submits `/motor_submissions/sub_3` with extra field `isAdminApproved: true` -> `PERMISSION_DENIED`.
6. **Email Unverified Write**: Signed-in user with `email_verified: false` tries to create `/motor_submissions/sub_4` -> `PERMISSION_DENIED`.
7. **Admin Email Spoof without Verification**: Attacker sets unverified email matching admin -> `isAdmin()` evaluates `false` -> `PERMISSION_DENIED`.
8. **Cross-User Submission Scraping (List)**: Technician A attempts to list `/motor_submissions` without filtering `authorId == uid` -> `PERMISSION_DENIED`.
9. **Terminal State Mutation**: Technician tries to update their already `'approved'` submission back to `'pending'` -> `PERMISSION_DENIED`.
10. **ID Poisoning (1.5KB Document ID)**: Attacker attempts to create `/motor_submissions/<1500-char-id>` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Client sends `createdAt` in the past instead of `request.time` -> `PERMISSION_DENIED`.
12. **Cross-Tenant Local Motor Access**: User A tries to read or write `/users/userB/local_motors/m1` -> `PERMISSION_DENIED`.
