import { describe, expect, it } from 'vitest';

import { fold, listCountries } from 'geodata-kit';
import { formatAddress, getAddressFormat, getPostalCodeRules, getRequiredAddressFields, isValidPostalCode, listRegions, normalizePostalCode, parseAddress, resolveRegion, type PostalAddress } from 'geodata-kit-address';
import { foldName } from 'geodata-kit-postal';

describe('postal-code rules', () => {
  it('accepts every example code of every country', () => {
    const failures: string[] = [];
    for (const country of listCountries()) {
      const rules = getPostalCodeRules(country.code);
      for (const example of rules?.examples ?? []) {
        if (normalizePostalCode(example, country.code) === null) failures.push(`${country.code} ${example}`);
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('geodata-kit-postal', () => {
  it('folds names exactly like geodata-kit', () => {
    for (const text of ['München', 'São Paulo', "Kane'ohe", 'St. Louis', 'Großenhain', 'Łódź', 'Ærøskøbing', 'Sainte-Foy']) {
      expect(foldName(text)).toBe(fold(text));
    }
  });
});

describe('formatAddress then parseAddress', () => {
  const addresses: PostalAddress[] = [
    { name: 'Jane Doe', addressLines: ['1600 Pennsylvania Avenue NW'], city: 'Washington', region: 'DC', postalCode: '20500', country: 'US' },
    { addressLines: ['1 Market St'], city: 'San Francisco', region: 'CA', postalCode: '94103', country: 'US' },
    { addressLines: ['350 Fifth Avenue'], city: 'New York', region: 'NY', postalCode: '10118', country: 'US' },
    { addressLines: ['1 Main St', 'Suite 4'], city: 'Austin', region: 'TX', postalCode: '78701-1234', country: 'US' },
    { addressLines: ['24 Sussex Drive'], city: 'Ottawa', region: 'ON', postalCode: 'K1M 1M4', country: 'CA' },
    { addressLines: ['Hauptstr. 1'], city: 'München', postalCode: '80331', country: 'DE' },
    { addressLines: ['Bahnhofstrasse 1'], city: 'Zürich', postalCode: '8001', country: 'CH' },
  ];
  const same = (a: string | null | undefined, b: string | null | undefined): boolean => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

  for (const address of addresses) {
    for (const mode of ['with the country given', 'with the country on the last line'] as const) {
      it(`gives the same fields back: ${address.city}, ${mode}`, async () => {
        const lines = formatAddress(address, { includeCountry: mode === 'with the country on the last line' });
        const parsed = await parseAddress(lines.join('\n'), mode === 'with the country given' ? { country: address.country } : {});
        expect(parsed.country).toBe(address.country);
        expect(parsed.postalCode).toBe(address.postalCode);
        expect(same(parsed.city, address.city), `city ${parsed.city}`).toBe(true);
        expect(parsed.region ?? null).toBe(address.region ?? null);
        expect(parsed.lines.map((line) => line.toLowerCase())).toEqual([address.name, ...(address.addressLines ?? [])].filter(Boolean).map((line) => line!.toLowerCase()));
      });
    }
  }

  it('finds the country of a US and a Canadian address without being told', async () => {
    for (const address of addresses.filter((entry) => entry.region)) {
      const parsed = await parseAddress(formatAddress(address).join('\n'));
      expect(parsed.country, address.city ?? '').toBe(address.country);
      expect(parsed.region, address.city ?? '').toBe(address.region);
    }
  });
});

describe('postal prefixes', () => {
  it('strips every prefix of every country in front of its example codes', () => {
    const failures: string[] = [];
    for (const country of listCountries()) {
      const rules = getPostalCodeRules(country.code);
      const example = rules?.examples[0];
      if (!rules || !example) continue;
      const expected = normalizePostalCode(example, country.code);
      // Latvia's codes carry the prefix themselves ("LV-1073"), so it is not put in front again.
      for (const prefix of rules.prefixes.filter((entry) => !example.startsWith(entry))) {
        if (normalizePostalCode(`${prefix}${example}`, country.code) !== expected) failures.push(`${country.code} ${prefix}${example}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('finds the country from every prefix that ends in a dash', async () => {
    const failures: string[] = [];
    for (const country of listCountries()) {
      const rules = getPostalCodeRules(country.code);
      const example = rules?.examples[0];
      if (!rules || !example) continue;
      for (const prefix of rules.prefixes.filter((entry) => entry.endsWith('-') && !example.startsWith(entry))) {
        const parsed = await parseAddress(`Main Street 1, ${prefix}${example} Sometown`);
        if (parsed.country !== country.code || parsed.postalCode !== normalizePostalCode(example, country.code)) {
          failures.push(`${prefix}${example}: ${parsed.country} ${parsed.postalCode}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('country arguments', () => {
  it('are read the same way by every function: code or name, unknown gives null or an empty list', async () => {
    const address = await import('geodata-kit-address');
    for (const name of ['DE', 'de', 'Germany', 'Deutschland', 'Allemagne']) {
      expect(address.getAddressFormat(name)?.pattern, name).toBe(address.getAddressFormat('DE')!.pattern);
      expect(address.getRequiredAddressFields(name), name).toEqual(address.getRequiredAddressFields('DE'));
      expect(address.getPostalCodeRules(name)?.prefixes, name).toEqual(['D-', 'DE-']);
      expect(address.normalizePostalCode('D-80331', name), name).toBe('80331');
      expect(address.isValidPostalCode('80331', name), name).toBe(true);
      expect(address.formatAddress({ city: 'Berlin', postalCode: '10117', country: name }), name).toEqual(['10117 Berlin']);
      expect((await address.parseAddress('10117 Berlin', { country: name })).city, name).toBe('Berlin');
    }
    expect(address.listRegions('United States').length).toBe(address.listRegions('US').length);
    expect(address.resolveRegion('Texas', 'USA')?.key).toBe('TX');
    expect(address.isValidRegion('TX', 'United States of America')).toBe(true);
    for (const unknown of ['ZZ', 'Atlantis', '']) {
      expect(address.getAddressFormat(unknown)).toBeNull();
      expect(address.getRequiredAddressFields(unknown)).toEqual([]);
      expect(address.listRegions(unknown)).toEqual([]);
      expect(address.resolveRegion('Texas', unknown)).toBeNull();
      expect(address.isValidRegion('TX', unknown)).toBe(false);
      expect(address.getPostalCodeRules(unknown)).toBeNull();
      expect(address.normalizePostalCode('80331', unknown)).toBeNull();
      expect(address.isValidPostalCode('80331', unknown)).toBe(false);
      expect(address.formatAddress({ city: 'Berlin', country: unknown })).toEqual([]);
      expect((await address.parseAddress('10117 Berlin', { country: unknown })).country).toBeNull();
    }
  });
});

describe('postal-code ranges', () => {
  it('follow the report of the data build: enforced only where every real code agrees', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const report = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'data', 'reports', 'address.json'), 'utf8')) as Record<string, string>;
    const enforced = Object.entries(report).filter(([, note]) => note.startsWith('region ranges enforced')).map(([code]) => code);
    expect(enforced).toEqual(expect.arrayContaining(['ES', 'IN', 'US', 'JP']));
    for (const code of ['BR', 'IT', 'RU', 'TR', 'UY']) expect(report[code], code).toContain('region ranges not enforced');
  });
});

describe('address data', () => {
  const read = async <T>(...parts: string[]): Promise<T> => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    return JSON.parse(readFileSync(join(import.meta.dirname, '..', 'data', ...parts), 'utf8')) as T;
  };

  it('compiles every postal pattern, second pattern and region range', async () => {
    type Formats = Record<string, { postal: { pattern: string | null; secondaryPattern: string | null } | null; regions: { key: string; postalPattern?: string }[] }>;
    const formats = await read<Formats>('address', 'formats.json');
    const failures: string[] = [];
    const compiles = (label: string, source: string): void => {
      try { new RegExp(source, 'i'); } catch { failures.push(label); }
    };
    for (const [country, format] of Object.entries(formats)) {
      if (format.postal?.pattern) compiles(`${country} pattern`, `^(?:${format.postal.pattern})$`);
      if (format.postal?.secondaryPattern) compiles(`${country} second pattern`, format.postal.secondaryPattern);
      for (const region of format.regions) if (region.postalPattern) compiles(`${country} ${region.key}`, `^(?:${region.postalPattern})`);
    }
    expect(failures).toEqual([]);
  });

  it('KZ: the alphanumeric codes and the old six digits', () => {
    expect(normalizePostalCode('z00y5m3', 'KZ')).toBe('Z00Y5M3');
    expect(normalizePostalCode('040900', 'KZ')).toBe('040900');
    expect(normalizePostalCode('Z00Y5', 'KZ')).toBeNull();
  });

  it('EG: seven-digit codes', () => {
    expect(normalizePostalCode('4460232', 'EG')).toBe('4460232');
    expect(getPostalCodeRules('EG')!.examples.every((example) => /^\d{7}$/.test(example))).toBe(true);
    expect(normalizePostalCode('123456', 'EG')).toBeNull();
  });

  it('KR: one merged region for Gwangju and South Jeolla, with its postal range', () => {
    const keys = listRegions('KR').map((region) => region.key);
    expect(keys).toHaveLength(16);
    expect(keys).toContain('전남광주통합특별시');
    expect(keys).not.toContain('광주광역시');
    expect(keys).not.toContain('전라남도');
    expect(resolveRegion('Jeonnam-Gwangju', 'KR')?.key).toBe('전남광주통합특별시');
    expect(normalizePostalCode('61452', 'KR')).toBe('61452'); // Gwangju, now in the merged region's range
    expect(normalizePostalCode('64000', 'KR')).toBeNull(); // in no region's range
  });

  it('BY: the seven regions with their ISO codes', () => {
    expect(listRegions('BY').map((region) => region.iso).sort()).toEqual(['BY-BR', 'BY-HM', 'BY-HO', 'BY-HR', 'BY-MA', 'BY-MI', 'BY-VI']);
    expect(resolveRegion('Minskaja voblasć', 'BY')?.iso).toBe('BY-MI');
  });

  it('MY: format, states and postal ranges (missing before: the download had failed)', async () => {
    expect(getAddressFormat('MY')!.pattern).toBe('%N%n%O%n%A%n%D%n%Z %C%n%S');
    expect(getRequiredAddressFields('MY')).toEqual(['addressLines', 'city', 'postalCode']);
    expect(listRegions('MY')).toHaveLength(16);
    expect(resolveRegion('Kuala Lumpur', 'MY')?.iso).toBe('MY-14');
    expect(normalizePostalCode('50450', 'MY')).toBe('50450');
    expect(normalizePostalCode('99000', 'MY')).toBeNull(); // in no state's range
    const report = await read<Record<string, string>>('reports', 'address.json');
    expect(report.MY).toMatch(/^region ranges enforced/);
  });

  it('KP: format and regions, and no postal codes, as the address data says', () => {
    expect(getAddressFormat('KP')!.latinPattern).toBe('%N%n%O%n%A%n%C%n%S, %Z');
    expect(listRegions('KP')).toHaveLength(13);
    expect(getPostalCodeRules('KP')).toBeNull();
  });

  it('IN: the unexplained fields %T %F %L of the format are left out, as before', () => {
    expect(getAddressFormat('IN')!.pattern).toContain('%T%n%F%n%L');
    expect(getAddressFormat('IN')!.lines).toEqual([['name'], ['organization'], ['addressLines'], ['city', 'postalCode'], ['region']]);
    expect(formatAddress({ addressLines: ['1 MG Road'], city: 'New Delhi', postalCode: '110001', region: 'Delhi', country: 'IN' })).toEqual(['1 MG Road', 'New Delhi 110001', 'Delhi']);
  });

  it('adds the post\'s own notes as optional fields', () => {
    const germany = getAddressFormat('DE')!;
    expect(germany.postalRulesDate).toBe('2015-01');
    expect(germany.exampleAddress).toEqual(['Herrn Quincy Happy', 'Wacholderweg 52a', '26133 OLDENBURG', 'GERMANY']);
    expect(germany.postalNotes).toContain('D-');
    expect(germany.maxLineLength).toBeUndefined();
    expect(getAddressFormat('FR')!.maxLineLength).toBe(38);
    // Absent, not null, where the post has no sheet.
    expect(Object.keys(getAddressFormat('XK')!)).not.toContain('postalRulesDate');
    // A copy: changing it changes nothing for the next caller.
    germany.exampleAddress!.push('X');
    expect(getAddressFormat('DE')!.exampleAddress).toHaveLength(4);
  });

  it('never lets the post\'s sheets change a rule', () => {
    // The Egyptian sheet requires region and postcode; the address data does not, and decides.
    expect(getRequiredAddressFields('EG')).toEqual(['addressLines', 'city']);
    // The Afghan sheet has six-digit codes; the address data has four.
    expect(isValidPostalCode('1001', 'AF')).toBe(true);
    expect(isValidPostalCode('100208', 'AF')).toBe(false);
  });
});
