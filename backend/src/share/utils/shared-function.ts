export interface IObject<T = unknown> {
  [key: string]: T;
}

export const ValidationMessages = {
  notEmpty: (property: string) => `${property} must be not empty!`,
  notExist: (property: string) => `${property} not exist!`,
};

export const formatStringObj = (strInput: string, obj?: IObject<unknown>, prefixObjStr = '') => {
  if (!obj) {
    return strInput;
  }
  let str = strInput;
  Object.keys(obj).forEach((key) => {
    if (obj[key]) {
      if (typeof obj[key] === 'object' && obj[key] !== null && !Array.isArray(obj[key])) {
        str = formatStringObj(str, obj[key] as IObject<unknown>, `${key}.`);
      }
      str = str.replace(new RegExp(`<<${prefixObjStr}${key}>>`, 'g'), String(obj[key]));
    }
  });

  return str;
};

export const capitalize = (value: string): string => {
  if (!value) {
    return value;
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
};

export const strToCamel = (value: string): string => {
  if (!value.includes('_')) {
    return value;
  }
  return value.replace(/_([a-zA-Z0-9])/g, (_, ch: string) => ch.toUpperCase());
};

export const strToSnake = (value: string): string => {
  return value.replace(/([A-Z])/g, '_$1').toLowerCase();
};
