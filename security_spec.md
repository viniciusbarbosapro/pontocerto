# Security Specification — PontoCerto

## 1. Data Invariants
1. Every document under `/users/{userId}/entries/{dateKey}` belongs exclusively to `userId` and must satisfy `ownerId == request.auth.uid == userId`.
2. Every document ID `dateKey` must match `^\d{4}-\d{2}-\d{2}$` and equal `incoming().date`.
3. Only valid `HH:MM` (24-hour) strings or `null` are allowed for `clockIn`, `lunchStart`, `lunchEnd`, and `clockOut`.
4. `note` is bounded to 240 characters.
5. `ownerId`, `date`, and `createdAt` are immutable after creation.
6. `createdAt` (on create) and `updatedAt` (on create and update) must match `request.time`.
7. Write operations require `request.auth.token.email_verified == true`.
8. `/users/{userId}/settings/profile` is restricted to `settingId == 'profile'` and strictly validated for schedule boundaries (`standardLunchMinutes` between 15 and 240, `alarmVolume` between 0.1 and 1.0, `alarmTone` in `['chime', 'bell', 'beep']`).
9. No shadow/extra fields are permitted on create (`hasOnly`) or update (`affectedKeys().hasOnly(...)`).
10. List queries on `/users/{userId}/entries` enforce `isOwner(userId) && resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read of `/users/u1/entries/2026-12-28` → DENIED
2. Cross-user read: user `u2` reading `/users/u1/entries/2026-12-28` → DENIED
3. Identity spoofing on create: `ownerId: "victimUid"` → DENIED
4. Unverified email write (`email_verified: false`) → DENIED
5. Path/date mismatch: doc path `2026-12-28` with `date: "2026-12-29"` → DENIED
6. Invalid time string: `clockIn: "25:99"` or `"7:45"` → DENIED
7. Shadow field injection on create: `{ ..., isAdmin: true }` → DENIED
8. Shadow field injection on update: `{ note: "ok", verified: true }` → DENIED
9. Oversized `note` (> 240 chars) → DENIED
10. Mutating immutable `ownerId` or `createdAt` on update → DENIED
11. Forged timestamp (`createdAt` or `updatedAt` != `request.time`) → DENIED
12. Out-of-bounds settings (`standardLunchMinutes: 500`, `alarmVolume: 99`, `alarmTone: "siren"`) → DENIED
