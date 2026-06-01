import { MessageCode } from 'src/share/constants/common.constants';
import { responseError } from 'src/share/utils/response-schema';
import { registerDecorator, ValidationOptions, ValidationArguments } from 'class-validator';

export function IsNotEmpty(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'IsNotEmpty',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [],
      validator: {
        validate(value: unknown, _args: ValidationArguments) {
          if (value !== 0 && !value) {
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
