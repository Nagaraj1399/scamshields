# ScamShield Firestore Security Specification

## 1. Data Invariants
1. User profiles (`/users/{userId}`) contain PII (`email`) and may only be read or modified by the verified owner (`request.auth.uid == userId`).
2. Family documents (`/families/{familyId}`) and all subcollections (`checks`, `alerts`, `summaries`) are strictly isolated to the family's `parentUid` and `guardianUid`.
3. Pairing codes (`/familyCodes/{code}`) never store PII (`email`, `guardianPhone`) and disallow `list` queries; only exact 6-digit `get` lookups are permitted by verified users.
4. Subcollection `list` rules evaluate `resource.data.parentUid` and `resource.data.guardianUid` directly without `get()` calls to avoid read amplification.
5. `scamPatterns` and `radarReports` store strictly anonymized/masked indicators (`isAnonymized == true`) with no raw phone numbers, emails, or user names.
6. All `createdAt` and `updatedAt` timestamps must match `request.time` (server timestamps).
7. Terminal alert statuses (`confirmed_scam`, `false_alarm`) lock status transitions on alerts while allowing checklist toggles only by family members.

## 2. The Dirty Dozen Adversarial Payloads
1. **Unauthenticated read of family**: `get(/families/fam1)` with `auth == null` -> `PERMISSION_DENIED`.
2. **Cross-family read**: `get(/families/fam1/checks/chk1)` by non-member `uid_attacker` -> `PERMISSION_DENIED`.
3. **Unverified email write**: `create(/families/fam1)` with `email_verified: false` -> `PERMISSION_DENIED`.
4. **Shadow field injection on user profile**: `create(/users/u1)` with extra `{ isAdmin: true }` -> `PERMISSION_DENIED`.
5. **Identity spoofing on check create**: `create(/families/fam1/checks/chk1)` with `createdByUid: "victim"` -> `PERMISSION_DENIED`.
6. **ID poisoning (oversized doc ID)**: `create(/families/${"a".repeat(200)})` -> `PERMISSION_DENIED`.
7. **Timestamp forgery**: `create(/pilotStudies/p1)` with client timestamp `createdAt != request.time` -> `PERMISSION_DENIED`.
8. **PII scrape via list on users**: `list(/users)` by authenticated user -> `PERMISSION_DENIED`.
9. **Blanket list on familyCodes**: `list(/familyCodes)` by authenticated user -> `PERMISSION_DENIED`.
10. **Immutable field overwrite on family**: `update(/families/fam1)` changing `parentUid` -> `PERMISSION_DENIED`.
11. **Terminal state override on alert**: `update(/families/fam1/alerts/a1)` changing `status` from `confirmed_scam` back to `new` -> `PERMISSION_DENIED`.
12. **Unbounded array exhaustion**: `create(/families/fam1/checks/chk1)` with `phoneNumbers` array length > 10 -> `PERMISSION_DENIED`.
