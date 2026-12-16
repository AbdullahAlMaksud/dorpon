import test from 'node:test';
import assert from 'node:assert/strict';
import { activeCategories, isApprovedFetchUrl, newsQuerySchema } from '@dorpon/shared';
import { edition, nextSlot, providerReset } from './publication.service.js';
import { editorial, museumFeature, reviewedFeature } from './features.service.js';

test('Dhaka midnight resets the two independent limits without moving source dates', () => {
  const late = new Date('2026-12-16T17:59:59.999Z');
  const early = new Date(+late + 1);
  assert.equal(edition(late).day, '2026-12-16');
  assert.equal(+edition(late).end, +early);
  assert.equal(edition(early).day, '2026-12-17');
  assert.equal(nextSlot('science', 3, late)?.editionSlot, 4);
  assert.equal(nextSlot('science', 4, late), null);
  assert.equal(nextSlot('facts', 1, late)?.editionSlot, 2);
  assert.equal(nextSlot('facts', 2, late), null);
  assert.equal(nextSlot('facts', 0, early)?.editionSlot, 1);
});

test('Gemini resets at Pacific midnight including daylight saving changes', () => {
  for (const [input, reset] of [
    ['2026-12-16T07:59Z', '2026-12-16T08:00Z'],
    ['2026-07-21T20:00Z', '2026-07-22T07:00Z'],
    ['2026-03-08T08:01Z', '2026-03-09T07:00Z'],
    ['2026-11-01T07:01Z', '2026-11-02T08:00Z'],
  ] as const) assert.equal(providerReset(Date.parse(input)), Date.parse(reset));
});

test('facts appear in the reader without expanding the RSS fetch allowlist', () => {
  assert.deepEqual(activeCategories, ['science', 'facts']);
  assert.equal(newsQuerySchema.parse({ category: 'facts' }).category, 'facts');
  assert.equal(new Set(editorial.map(item => item.key)).size, editorial.length);
  for (const item of editorial) {
    assert.equal(new Set(item.sources.map(source => new URL(source.url).hostname)).size, 2);
    assert.ok(item.sources.every(source => !isApprovedFetchUrl(source.url)));
    const reviewed = reviewedFeature(item);
    if (reviewed) {
      assert.equal(reviewed.body.length, item.paragraphs.length);
      assert.ok(!reviewed.title.includes('—'));
    }
  }
});

test('museum material must be public domain with two matching identifiers', () => {
  const object = { objectID: 123, isPublicDomain: true, accessionNumber: 'abc',
    title: 'Map of a city', objectDate: '1900', medium: 'ink', objectName: 'Map',
    department: 'Prints', culture: '', artistDisplayName: '', dimensions: '',
    objectWikidata_URL: 'https://www.wikidata.org/wiki/Q45',
    primaryImageSmall: 'https://images.metmuseum.org/map.jpg' };
  const value = (s: string) => [{ mainsnak: { datavalue: { value: s } } }];
  const entity = { id: 'Q45', claims: { P3634: value('123'), P217: value('abc') } };
  assert.equal(museumFeature(object, entity)?.key, 'met-123');
  assert.equal(museumFeature({ ...object, objectID: 456 }, entity), undefined);
  assert.equal(museumFeature({ ...object, accessionNumber: 'def' }, entity), undefined);
  assert.throws(() => museumFeature({ ...object, isPublicDomain: false }, entity));
  assert.throws(() => museumFeature({ ...object, primaryImageSmall: 'https://example.com/' }, entity));
});
