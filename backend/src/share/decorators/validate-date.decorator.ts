import { MessageCode, YYYYMMDD_FORMAT_REGEX } from 'src/share/constants/common.constants';
import { isDate } from 'src/share/utils/date';
import { responseError } from 'src/share/utils/response-schema';
import { ValidationArguments, ValidationOptions, registerDecorator } from 'class-validator';

export function IsDateString(regex?: RegExp, validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isDateString',
      target: object.constructor,
      propertyName: propertyName,
      constraints: [regex],
      options: validationOptions,
      validator: {
        validate(text: string, args: ValidationArguments) {
          return (
            !text ||
            (text &&
              isDate(text) &&
              (args.constraints[0] ? args.constraints[0] : YYYYMMDD_FORMAT_REGEX).test(text))
          );
        },
        defaultMessage(args: ValidationArguments) {
          // here you can provide default error message if validation failed
          return responseError(MessageCode.MSG_422, {
            fieldName: args.property,
          });
        },
      },
    });
  };
}
