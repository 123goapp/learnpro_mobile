import { registerDecorator, ValidationArguments, ValidationOptions } from 'class-validator';
import { MessageCode } from 'src/share/constants/common.constants';
import { responseError } from 'src/share/utils/response-schema';

export function IsNotEmptyArray(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'IsNotEmptyArray',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, _args: ValidationArguments) {
          if (!Array.isArray(value) || value.length <= 0) {
            return false;
          }
          return true;
        },
        defaultMessage(args: ValidationArguments) {
          return responseError(MessageCode.MSG_422, {
            fieldName: args.property,
          });
        },
      },
    });
  };
}
