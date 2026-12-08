import { describe, expect, it } from 'vitest';
import { findHeadings, frequentTerms, suggestQuestions, groundedSuggestions, sectionAnswer } from '../src/lib/suggest';

const pages = [
  { page: 1, text: 'Tenancy Agreement\n1. Rent and Payment\nThe rent is paid monthly. The rent is 950.\n2. Deposit\nThe deposit is 1,200.' },
  { page: 2, text: 'Section 3: Pets\nPets need consent. The landlord decides on pets.\nSigned: J. Doe, 12/03/2026' },
];

describe('suggestions', () => {
  it('finds headings and strips numbering', () => {
    expect(findHeadings(pages)).toEqual(['Tenancy Agreement', 'Rent and Payment', 'Deposit', 'Pets']);
  });
  it('finds frequent content words', () => {
    expect(frequentTerms(pages, 2).sort()).toEqual(['pets', 'rent']);
  });
  it('builds a few distinct questions', () => {
    const qs = suggestQuestions(pages, 4);
    expect(qs.length).toBeGreaterThan(0);
    expect(qs.length).toBeLessThanOrEqual(4);
    expect(qs[0]).toBe('What does the “Rent and Payment” section say?');
    expect(new Set(qs).size).toBe(qs.length);
  });
});


import { BM25 } from '../src/lib/bm25';
import { chunkPages } from '../src/lib/chunk';
import { selectAnswer } from '../src/lib/answer';

// Text from scripts/make-sample.py, with the sample's page boundaries.
const samplePages = [
  {
    "page": 1,
    "text": "Assured Shorthold Tenancy Agreement\n1. Parties\nThis agreement is made between Harbourline Lettings Ltd (the Landlord) and Priya Natarajan (the Tenant). Both parties are fictional and any resemblance to real people or companies is coincidental. The property is Flat 4B, 27 Lantern Row, Millbrook, a fictional one-bedroom flat let unfurnished except for the kitchen appliances listed in the inventory.\n2. Term\nThe tenancy is a fixed term of twelve months starting on 1 March 2026 and ending on 28 February 2027. After the fixed term the tenancy continues on a rolling monthly basis unless either party ends it.\n3. Rent\nThe rent is 1,150 pounds per calendar month. Rent is payable in advance on the 1st day of each month by standing order to the account named in Schedule A. If rent is more than 14 days late, the Landlord may charge interest at 3% above the Bank of England base rate on the late amount. The Landlord may review the rent once a year, giving at least one month written notice of any increase.\n4. Deposit\nThe Tenant pays a security deposit of 1,325 pounds before moving in. The deposit is protected in the Safehold Deposit Scheme within 30 days of receipt, and the Tenant receives the scheme certificate by email. At the end of the tenancy the deposit is returned within 10 days of both parties agreeing the amount. Deductions may be made only for unpaid rent, damage beyond fair wear and tear, missing items, or cleaning needed to return the property to the condition recorded in the inventory."
  },
  {
    "page": 2,
    "text": "\n5. Bills and utilities\nThe Tenant is responsible for electricity, gas, water, broadband and council tax from the start date. The Landlord pays the building service charge and buildings insurance. The Tenant should arrange contents insurance.\n6. Repairs and maintenance\nThe Landlord is responsible for repairs to the structure and exterior, the boiler, heating and hot water, and the electrics and plumbing. Urgent repairs such as a gas leak, flooding or no heating in winter will be attended within 24 hours of being reported. The Tenant must report any repair needed promptly using the maintenance line on 0300 555 0142 (a fictional number) and must keep the property clean, ventilated and free of damp caused by drying clothes indoors without ventilation. The Tenant replaces light bulbs and smoke alarm batteries.\n7. Pets and smoking\nThe Tenant may keep one cat or one small dog with the Landlord's written consent, which will not be unreasonably refused. A pet may require professional carpet cleaning at the end of the tenancy. Smoking and vaping are not permitted anywhere inside the property or on the balcony.\n8. Guests and subletting\nGuests may stay for up to 14 nights in any three-month period. The Tenant must not sublet the property, or list it on short-stay rental websites, without the Landlord's prior written agreement."
  },
  {
    "page": 3,
    "text": "\n9. Access and inspections\nThe Landlord or their agent may inspect the property up to four times a year, giving at least 24 hours written notice and visiting at a reasonable time of day. In an emergency the Landlord may enter without notice.\n10. Ending the tenancy\nDuring the fixed term, the tenancy can be ended early only by mutual agreement. A break clause allows either party to end the tenancy after six months by giving two months written notice. Once the tenancy is rolling monthly, the Tenant must give at least one month written notice and the Landlord must give at least two months written notice. On the last day the Tenant returns all keys, including the bike store key, and leaves a forwarding address.\n11. Contacts\nNotices may be sent by email to lettings@harbourline.example or by post to the Landlord's office at 2 Quay Street, Millbrook. The Tenant's email address for notices is recorded in Schedule A."
  }
];
const sampleChunks = chunkPages(samplePages);
const sampleIndex = new BM25(sampleChunks.map(c => c.text));
const answerSuggestion = (q: string) => sectionAnswer(q, samplePages) ?? selectAnswer(q, sampleIndex.search(q).map((h, rank) => ({chunk: sampleChunks[h.index], rank})), t => sampleIndex.idf(t));

describe('sample starter questions', () => {
  it('links the rent heading to the actual text on page one', () => {
    const a = sectionAnswer('What does the “Rent” section say?', samplePages);
    expect(a?.sentences.some(s => s.page === 1 && s.text.includes('1,150 pounds'))).toBe(true);
  });
  it('returns an answer for every displayed sample suggestion', () => {
    const questions = groundedSuggestions(samplePages, sampleChunks, 3);
    expect(questions).toHaveLength(3);
    for (const q of questions) {
      const a = answerSuggestion(q);
      expect(a.abstained, q).toBe(false);
      expect(a.sentences.length, q).toBeGreaterThan(0);
      for (const s of a.sentences) expect(samplePages[s.page - 1].text.replace(/\s+/g, ' ')).toContain(s.text);
    }
  });
});
