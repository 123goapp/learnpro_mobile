import { getDateString, isDate } from '../date';

describe('DateUtils', () => {
  describe('isDate', () => {
    it('value is date string', () => {
      expect(isDate('2022-01-01')).toEqual(true);
      expect(isDate('2022-01-01 10:00')).toEqual(true);
      expect(isDate('2020')).toEqual(true);
      expect(isDate('2020-01')).toEqual(true);
    });

    it('string is not a date', () => {
      expect(isDate('TestSnake')).toEqual(false);
      expect(isDate('20203-30-12')).toEqual(false);
    });
  });

  describe('getDateString', () => {
    it('normal case', () => {
      expect(getDateString(new Date('2021-01-01 15:00'))).toEqual('2021-01-01');
    });
  });
});
