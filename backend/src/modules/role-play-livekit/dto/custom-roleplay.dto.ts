import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateCustomRoleplayDto {
  @ApiProperty({ example: 'Ordering coffee at a cafe' })
  @IsString()
  @IsNotEmpty()
  scenario: string;

  @ApiProperty({ example: 'Customer' })
  @IsString()
  @IsNotEmpty()
  roleLearner: string;

  @ApiProperty({ example: 'Barista' })
  @IsString()
  @IsNotEmpty()
  roleAI: string;

  @ApiProperty({ example: 'Practice ordering coffee politely in English.' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ example: '2a4b7b4f-3b89-4c52-9b67-6a4f87b7a111' })
  @IsUUID()
  characterId: string;

  @ApiProperty({ example: '0e1878d4-a44a-4481-a551-752b543756f6' })
  @IsString()
  @IsNotEmpty()
  userId: string;
}

export class UpdateCustomRoleplayDto {
  @ApiPropertyOptional({ example: 'Ordering coffee at a cafe' })
  @IsString()
  @IsOptional()
  scenario?: string;

  @ApiPropertyOptional({ example: 'Customer' })
  @IsString()
  @IsOptional()
  roleLearner?: string;

  @ApiPropertyOptional({ example: 'Barista' })
  @IsString()
  @IsOptional()
  roleAI?: string;

  @ApiPropertyOptional({ example: 'Practice ordering coffee politely in English.' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: '2a4b7b4f-3b89-4c52-9b67-6a4f87b7a111' })
  @IsUUID()
  @IsOptional()
  characterId?: string;
}

export class QueryCustomRoleplayDto {
  @ApiProperty({ example: '0e1878d4-a44a-4481-a551-752b543756f6' })
  @IsString()
  @IsNotEmpty()
  userId: string;

  @ApiPropertyOptional({ example: 'coffee' })
  @IsString()
  @IsOptional()
  search?: string;
}
