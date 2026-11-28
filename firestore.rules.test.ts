/**
 * Dirty Dozen Security Test Specification for ScamShield Firestore Rules
 *
 * Run against Firebase Emulator Suite when testing locally:
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */
export const dirtyDozenPayloads = [
  {
    name: '01_unauthenticated_family_read',
    auth: null,
    operation: 'get',
    path: 'families/fam_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02_cross_family_check_read',
    auth: { uid: 'attacker_uid', email_verified: true },
    operation: 'get',
    path: 'families/fam_1/checks/chk_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03_unverified_email_family_create',
    auth: { uid: 'user_1', email_verified: false },
    operation: 'create',
    path: 'families/fam_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04_shadow_field_on_user_profile',
    auth: { uid: 'user_1', email_verified: true },
    operation: 'create',
    path: 'users/user_1',
    payload: { uid: 'user_1', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05_identity_spoofing_on_check_create',
    auth: { uid: 'user_1', email_verified: true },
    operation: 'create',
    path: 'families/fam_1/checks/chk_1',
    payload: { createdByUid: 'victim_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06_id_poisoning_oversized_family_id',
    auth: { uid: 'user_1', email_verified: true },
    operation: 'create',
    path: `families/${'a'.repeat(200)}`,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07_timestamp_forgery_on_pilot_study',
    auth: { uid: 'user_1', email_verified: true },
    operation: 'create',
    path: 'pilotStudies/study_1',
    payload: { createdAt: new Date('2020-01-01T00:00:00Z') },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08_users_collection_list_scrape',
    auth: { uid: 'user_1', email_verified: true },
    operation: 'list',
    path: 'users',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09_family_codes_list_scrape',
    auth: { uid: 'user_1', email_verified: true },
    operation: 'list',
    path: 'familyCodes',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10_immutable_parent_uid_overwrite',
    auth: { uid: 'guardian_1', email_verified: true },
    operation: 'update',
    path: 'families/fam_1',
    payload: { parentUid: 'attacker_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11_terminal_alert_status_regression',
    auth: { uid: 'guardian_1', email_verified: true },
    operation: 'update',
    path: 'families/fam_1/alerts/alert_1',
    payload: { status: 'new' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12_unbounded_phone_array_exhaustion',
    auth: { uid: 'user_1', email_verified: true },
    operation: 'create',
    path: 'families/fam_1/checks/chk_1',
    payload: { phoneNumbers: Array(25).fill('+919999999999') },
    expected: 'PERMISSION_DENIED',
  },
];
