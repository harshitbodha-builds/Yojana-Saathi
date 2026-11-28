import { describe, expect, it } from 'vitest';
import { sanitizeProfileForStorage } from './db';

describe('DPDP storage sanitizer', () => {
  it('strips all forbidden PII fields regardless of casing while keeping non-PII profile attributes', () => {
    const dirty = {
      id: 'prof_1',
      name_or_nickname: 'Ramesh',
      aadhaar_number: '1111-2222-3333',
      aadhaar_no: '111122223333',
      aadhar_number: '9999',
      Aadhaar_Number: '0000',
      bank_account_number: '1234567890',
      bank_account_no: '1234',
      account_number: '5678',
      account_no: '999',
      raw_photo: 'data:image/png;base64,AAA',
      documents_held: ['aadhaar', 'bank_passbook'],
      age: 65,
      state: 'WB',
    };

    const clean = sanitizeProfileForStorage(dirty);
    expect(clean).toEqual({
      id: 'prof_1',
      name_or_nickname: 'Ramesh',
      documents_held: ['aadhaar', 'bank_passbook'],
      age: 65,
      state: 'WB',
    });
  });
});
