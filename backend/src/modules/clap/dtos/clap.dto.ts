import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDate, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateClapDto {
  @IsOptional()
  @IsNumber()
  id?: number;

  @ApiProperty({
    description: 'Date of retention record',
    example: '2025-01-01',
  })
  @IsDate()
  @Transform(({ value }) => new Date(value))
  @IsNotEmpty()
  date: Date;

  @ApiProperty({ description: 'Country of the clap' })
  @IsNotEmpty()
  @IsString()
  country: string;

  @ApiProperty({ description: 'Screen of the clap' })
  @IsNotEmpty()
  @IsString()
  screen: string;

  @ApiProperty({ description: 'Time of the clap' })
  @IsNotEmpty()
  @IsString()
  time: string;
}

export class UpdateClapDto extends PartialType(CreateClapDto) {}

export class ClapQueryDto extends PartialType(CreateClapDto) {
  @ApiProperty({
    description: 'The start date time associated with the entity',
    // example: '2021-01-01',
    required: false,
  })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiProperty({
    description: 'The end date time associated with the entity',
    // example: '2021-01-31',
    required: false,
  })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiProperty({
    required: false,
    type: Boolean,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true')
  exportCsv?: boolean = false;
}
