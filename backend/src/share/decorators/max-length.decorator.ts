import { MessageCode } from 'src/share/constants/common.constants';
import { responseError } from 'src/share/utils/response-schema';
import { ValidationArguments, ValidationOptions, registerDecorator } from 'class-validator';

export function CustomMaxLength(max: number, validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'customMaxLength',
      target: object.constructor,
      propertyName: propertyName,
      constraints: [max],
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const length = typeof value === 'string' || Array.isArray(value) ? value.length : 0;
          return length <= args.constraints[0];
        },
        defaultMessage(args: ValidationArguments) {
          return responseError(MessageCode.MSG_422, {
            fieldName: args.property,
            maxLength: [args.constraints],
          });
        },
      },
    });
  };
}
