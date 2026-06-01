import { ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { DataSource } from 'typeorm';
import { ValidationArguments } from 'class-validator/types/validation/ValidationArguments';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

@Injectable()
@ValidatorConstraint({ name: 'IsNotExist', async: true })
export class IsNotExist implements ValidatorConstraintInterface {
  constructor(
    @InjectDataSource()
    private dataSource: DataSource,
  ) {}

  async validate(value: string, validationArguments: ValidationArguments) {
    const repository = validationArguments.constraints[0];
    const pathToProperty = validationArguments.constraints[1];
    const isDefaultValue = validationArguments.constraints[2];

    if (validationArguments.object['id']) {
      return true;
    }
    const entity: unknown = await this.dataSource.getRepository(repository).findOne({
      where: {
        [pathToProperty ? pathToProperty : validationArguments.property]:
          pathToProperty && !isDefaultValue ? value?.[pathToProperty] : value,
      },
    });

    return !entity;
  }
}
