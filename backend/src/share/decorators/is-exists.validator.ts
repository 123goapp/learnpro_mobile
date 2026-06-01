import { ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { ValidationArguments } from 'class-validator/types/validation/ValidationArguments';
import { Injectable } from '@nestjs/common';

@Injectable()
@ValidatorConstraint({ name: 'IsExist', async: true })
export class IsExist implements ValidatorConstraintInterface {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async validate(value: string, validationArguments: ValidationArguments) {
    const repository = validationArguments.constraints[0];
    const pathToProperty = validationArguments.constraints[1];
    const isDefaultValue = validationArguments.constraints[2];

    const entity = await this.dataSource.getRepository(repository).findOne({
      where: {
        [pathToProperty ? pathToProperty : validationArguments.property]:
          pathToProperty && !isDefaultValue ? value?.[pathToProperty] : value,
      },
    });
    return Boolean(entity);
  }
}
