import { describe, expect, it } from 'vitest';
import { openTab, pageKey, tourTabPath } from './tabs';

describe('tour tab addresses (#159)', () => {
  it('gives every tab its own address and keeps a private code', () => {
    expect(tourTabPath('TR-AB12', 'budget')).toBe('/tours/TR-AB12/budget');
    expect(tourTabPath('TR-AB12', 'overview')).toBe('/tours/TR-AB12');
    expect(tourTabPath('TR-AB12', 'safety', '?code=XY')).toBe('/tours/TR-AB12/safety?code=XY');
  });
  it('reopens the tab from the address after a reload', () => {
    expect(openTab('budget', ['overview', 'tourmates', 'budget'])).toBe('budget');
  });
  it('falls back to Overview for a tab this tour does not have', () => {
    expect(openTab('budget', ['overview', 'tourmates'])).toBe('overview');
    expect(openTab(undefined, ['overview'])).toBe('overview');
  });
  it('treats all tabs of one tour as one page, so a tab change does not mount the page again', () => {
    expect(pageKey('/tours/TR-AB12/safety')).toBe('/tours/TR-AB12');
    expect(pageKey('/tours/TR-AB12/budget')).toBe(pageKey('/tours/TR-AB12'));
    expect(pageKey('/tours/TR-AB12/')).toBe('/tours/TR-AB12');
  });
  it('keeps other pages apart', () => {
    expect(pageKey('/tours/find/people')).toBe('/tours/find/people');
    expect(pageKey('/tours/find')).toBe('/tours/find');
    expect(pageKey('/tours/TR-AB12')).not.toBe(pageKey('/tours/TR-CD34'));
    expect(pageKey('/communities/hikers/members')).toBe('/communities/hikers/members');
    expect(pageKey('/')).toBe('/');
  });
  it('treats one ledger\'s screens as one page (#243)', () => {
    expect(pageKey('/ledgers/l1/expenses/new')).toBe('/ledgers/l1');
    expect(pageKey('/ledgers/l1/expenses/e9')).toBe(pageKey('/ledgers/l1'));
    expect(pageKey('/ledgers/l1/people')).not.toBe(pageKey('/ledgers/l2/people'));
    expect(pageKey('/ledgers')).toBe('/ledgers');
    expect(pageKey('/ledgers/new')).toBe('/ledgers/new');
    expect(pageKey('/ledgers/join')).toBe('/ledgers/join');
  });
});
