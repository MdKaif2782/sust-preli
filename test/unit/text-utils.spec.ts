import { normalize, containsBangla, foldBanglaDigits } from '../../src/common/utils/text-normalize';
import { extractAmounts } from '../../src/common/utils/amount-extractor';
import { normalizePhone, extractPhones, extractCounterpartyIds } from '../../src/common/utils/phone-extractor';

describe('text-normalize', () => {
  it('folds Bangla digits to ASCII', () => {
    expect(foldBanglaDigits('৫০০০')).toBe('5000');
  });
  it('lowercases and collapses whitespace', () => {
    expect(normalize('  I   SENT  Money ')).toBe('i sent money');
  });
  it('detects Bangla script', () => {
    expect(containsBangla('আমি টাকা পাঠিয়েছি')).toBe(true);
    expect(containsBangla('I sent money')).toBe(false);
  });
});

describe('amount-extractor', () => {
  const ex = (s: string) => extractAmounts(normalize(s));
  it('reads plain and grouped digits', () => {
    expect(ex('I sent 5000')).toContain(5000);
    expect(ex('I sent 5,000 taka')).toContain(5000);
  });
  it('reads "5k" and "5 hazar"', () => {
    expect(ex('about 5k')).toContain(5000);
    expect(ex('5 hazar taka')).toContain(5000);
  });
  it('reads Bangla numerals', () => {
    expect(ex('আমি ২০০০ টাকা পাঠিয়েছি')).toContain(2000);
  });
  it('does not treat a clock time as an amount', () => {
    expect(ex('around 2pm today')).not.toContain(2);
  });
  it('ignores long digit runs (phone/txn ids)', () => {
    expect(ex('the number was 01712345678')).not.toContain(1712345678);
  });
});

describe('phone-extractor', () => {
  it('normalises +880 and 01 forms to the same canonical number', () => {
    expect(normalizePhone('+8801719876543')).toBe('01719876543');
    expect(normalizePhone('01719876543')).toBe('01719876543');
    expect(normalizePhone('8801719876543')).toBe('01719876543');
  });
  it('extracts phones from text', () => {
    expect(extractPhones(normalize('call me at 01712345678'))).toContain('01712345678');
  });
  it('extracts merchant/agent/biller ids', () => {
    expect(extractCounterpartyIds('cash in via AGENT-318 failed')).toContain('AGENT-318');
    expect(extractCounterpartyIds('paid biller-desco')).toContain('BILLER-DESCO');
  });
});
