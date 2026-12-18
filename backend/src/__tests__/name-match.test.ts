import { describe, it, expect } from 'vitest';
import { compareNames } from '../utils/name-match.js';

describe('compareNames', () => {
  it.each([
    ['Kwame Asante', 'KWAME ASANTE', 'match'],
    ['Asante Kwame', 'KWAME ASANTE', 'match'], // any order
    ['Kwame Asante', 'KWAME OSEI ASANTE', 'match'], // a middle name
    ['Akosua Ofori-Attá', 'AKOSUA OFORI ATTA', 'match'], // accents and hyphens
    ['Ama', 'AMA', 'match'],
    ['Kwame', 'KWAME ASANTE', 'partial'],
    ['Kwame Mensah', 'KWAME ASANTE', 'partial'],
    ['Yaw Boateng', 'KWAME ASANTE', 'mismatch'],
    ['K. A.', 'KWAME ASANTE', 'mismatch'], // initials alone prove nothing
  ])('%s vs %s: %s', (given, registered, expected) => {
    expect(compareNames(given, registered)).toBe(expected);
  });
});
