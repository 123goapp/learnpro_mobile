import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

/**
 * Body cho PATCH /users/user/isnew/:userId — FE flip `isNew=false` sau khi user
 * vào app lần đầu (hết là "user mới"). Khớp ProfileService.updateUserIsNew (iOS):
 * body { isNew: Bool }, response { success, message, data: { id, isNew } }.
 */
export class UpdateIsNewDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  isNew: boolean;
}
