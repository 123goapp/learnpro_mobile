// import { ApiProperty, OmitType, PickType } from '@nestjs/swagger';
// import { Type } from 'class-transformer';
// import {
//   IsBoolean,
//   IsEnum,
//   IsInt,
//   IsNotEmpty,
//   IsNumber,
//   IsOptional,
// } from 'class-validator';
// import { TopicBlockEnum } from '../history.constant';

// export class CreateUserSubTopicStatusDto {
//   @IsNumber()
//   @IsNotEmpty()
//   userId: string;

//   @IsNumber()
//   @IsNotEmpty()
//   subTopicId: number;

//   @IsBoolean()
//   @IsOptional()
//   isActive?: boolean;
// }

// export class UnlockUserSubTopicStatusDto {
//   @ApiProperty({
//     example: 1,
//     description: 'ID của user',
//     type: Number,
//   })
//   @IsNumber()
//   @IsNotEmpty()
//   userId: string;

//   @ApiProperty({
//     example: 1,
//     description: 'ID của sub-topic',
//     type: Number,
//     required: false,
//   })
//   @IsNumber()
//   @IsOptional()
//   topicId?: number;

//   @ApiProperty({
//     example: 1,
//     description: 'ID của sub-topic',
//     type: Number,
//     required: false,
//   })
//   @IsNumber()
//   @IsOptional()
//   subTopicId?: number;
// }

// export class UpdateUserSubTopicStatusDto extends OmitType(
//   UnlockUserSubTopicStatusDto,
//   ['topicId']
// ) {
//   @ApiProperty({
//     example: TopicBlockEnum.WARM_UP,
//     description: 'Loại block của lesson (Warm-up, Practice, etc.)',
//     enum: Object.values(TopicBlockEnum).filter(
//       (value) => typeof value === 'number'
//     ),
//     required: false,
//   })
//   @Type(() => Number)
//   @IsEnum(TopicBlockEnum)
//   @IsOptional()
//   blockTypeCurrent?: TopicBlockEnum;

//   @ApiProperty({
//     example: true,
//     description: 'Trạng thái hoàn thành của lesson',
//     required: false,
//   })
//   @IsBoolean()
//   @IsOptional()
//   completed?: boolean;
// }

// export class UserSubTopicQueryStatusDto {
//   @ApiProperty({
//     example: 2,
//     description: 'ID của user cần tìm',
//     type: Number,
//   })
//   @IsInt()
//   @Type(() => Number)
//   @IsNotEmpty()
//   userId: string;

//   // @ApiProperty({
//   //   example: 1,
//   //   description: 'ID của topic cần tìm',
//   //   type: Number,
//   // })
//   // @IsInt()
//   // @Type(() => Number)
//   // @IsNotEmpty()
//   // topicId: number;

//   @ApiProperty({
//     example: 1,
//     description: 'ID của sub topic cần tìm',
//     type: Number,
//     required: false,
//   })
//   @IsInt()
//   @Type(() => Number)
//   @IsOptional()
//   subTopicId?: number;

//   @ApiProperty({
//     example: TopicBlockEnum.WARM_UP,
//     description: 'Loại block của lesson (Warm-up, Practice, etc.)',
//     enum: Object.values(TopicBlockEnum).filter(
//       (value) => typeof value === 'number'
//     ),
//     required: false,
//   })
//   @Type(() => Number)
//   @IsEnum(TopicBlockEnum)
//   blockType?: TopicBlockEnum;
// }

// export class DeleteUserSubTopicStatusDto extends PickType(
//   UserSubTopicQueryStatusDto,
//   ['userId', 'taskSubTopicId']
// ) { }

import { ApiProperty, OmitType, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { TopicBlockEnum } from '../history.constant';

export class CreateUserSubTopicStatusDto {
  @IsString()
  @Type(() => String)
  @IsNotEmpty()
  userId: string;

  // ✅ Đổi subTopicId → taskSubTopicId
  @IsNumber()
  @IsNotEmpty()
  taskSubTopicId: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UnlockUserSubTopicStatusDto {
  @ApiProperty({
    example: 'user-uuid',
    description: 'ID của user',
    type: String,
  })
  @IsString()
  @Type(() => String)
  @IsNotEmpty()
  userId: string;

  @ApiProperty({
    example: 1,
    description: 'ID của topic',
    type: Number,
    required: false,
  })
  @IsNumber()
  @IsOptional()
  topicId?: number;

  // ✅ Đổi subTopicId → taskSubTopicId
  @ApiProperty({
    example: 1,
    description: 'ID của task-sub-topic (thay cho subTopic)',
    type: Number,
    required: false,
  })
  @IsNumber()
  @IsOptional()
  taskSubTopicId?: number;
}

export class UpdateUserSubTopicStatusDto extends OmitType(UnlockUserSubTopicStatusDto, [
  'topicId',
]) {
  @ApiProperty({
    example: TopicBlockEnum.WARM_UP,
    description: 'Loại block của lesson (Warm-up, Practice, etc.)',
    enum: Object.values(TopicBlockEnum).filter((value) => typeof value === 'number'),
    required: false,
  })
  @Type(() => Number)
  @IsEnum(TopicBlockEnum)
  @IsOptional()
  blockTypeCurrent?: TopicBlockEnum;

  @ApiProperty({
    example: true,
    description: 'Trạng thái hoàn thành của lesson',
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  completed?: boolean;
}

export class UserSubTopicQueryStatusDto {
  @ApiProperty({
    example: 'user-uuid',
    description: 'ID của user cần tìm',
    type: String,
  })
  @IsString()
  @Type(() => String)
  @IsNotEmpty()
  userId: string;

  // ✅ Đổi subTopicId → taskSubTopicId
  @ApiProperty({
    example: 1,
    description: 'ID của task sub topic cần tìm',
    type: Number,
    required: false,
  })
  @IsInt()
  @Type(() => Number)
  @IsOptional()
  subTopicId?: number;

  // @ApiProperty({
  //   description: 'Loại block của lesson (Warm-up, Practice, etc.)',
  //   required: false,
  // })
  // @Type(() => Number)
  // @IsEnum(TopicBlockEnum)
  blockType?: TopicBlockEnum;
}

export class DeleteUserSubTopicStatusDto extends PickType(UserSubTopicQueryStatusDto, [
  'userId',
  'subTopicId',
]) {}
