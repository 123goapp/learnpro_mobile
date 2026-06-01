import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateFolderDto {
  @ApiProperty({ description: 'User ID', example: 'user-uuid' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: 'Folder name', example: 'Daily Speaking' })
  @IsString()
  @MaxLength(120)
  name: string;
}
