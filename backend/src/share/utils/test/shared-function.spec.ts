import { getDateDiff } from '../date';
import { capitalize, strToCamel, strToSnake } from '../shared-function';

describe('SharedFunction', () => {
  describe('strToCamel', () => {
    it('normal case', () => {
      expect(strToCamel('test_snake')).toEqual('testSnake');
    });

    it('string which is not snake_case', () => {
      expect(strToCamel('TestSnake')).toEqual('TestSnake');
    });
  });

  describe('strToSnake', () => {
    it('normal case', () => {
      expect(strToSnake('testSnake')).toEqual('test_snake');
    });

    it('string which is not snake_case', () => {
      expect(strToSnake('TestSnake')).toEqual('_test_snake');
    });
  });

  describe('getDateDiff', () => {
    it('normal case', () => {
      expect(getDateDiff(new Date('2023-01-01'), new Date('2023-01-10'))).toEqual(9);
      expect(getDateDiff(new Date('2023-01-01'), new Date('2023-02-01'))).toEqual(31);
    });
  });

  describe('getDateDiff', () => {
    it('normal case', () => {
      expect(getDateDiff(new Date('2023-01-01'), new Date('2023-01-10'))).toEqual(9);
      expect(getDateDiff(new Date('2023-01-01'), new Date('2023-02-01'))).toEqual(31);
    });
  });

  describe('capitalize', () => {
    it('normal case', () => {
      expect(capitalize('hello')).toEqual('Hello');
      expect(getDateDiff(new Date('2023-01-01'), new Date('2023-02-01'))).toEqual(31);
    });
  });
});
