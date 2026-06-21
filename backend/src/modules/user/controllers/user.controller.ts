import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Request } from 'express';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { SelfUserGuard } from '../../../common/guards/self-user.guard';
import { Public } from '../../../common/decorators/public.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { PaginatedResponseDto } from '../../../common/dto/paginated-response.dto';
import { CreateUserDto } from '../dtos/create-user.dto';
import { UpdateBalanceDto } from '../dtos/update-balance.dto';
import { UpdateUserDto } from '../dtos/update-user.dto';
import { UpdateIsNewDto } from '../dtos/update-is-new.dto';
import { QueryUserDto } from '../dtos/query-user.dto';
import { UserService } from '../services/user.service';
import { UpdateTimeDto } from '../dtos/update-time.dto';
import { FileInterceptor } from '@nestjs/platform-express';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Public()
  @Post()
  @ApiOperation({ summary: 'Create user' })
  @ApiResponse({ status: 201, type: ApiResponseDto })
  create(@Body() payload: CreateUserDto) {
    return this.userService.create(payload);
  }

  @Get()
  @ApiOperation({ summary: 'Get users with pagination' })
  @ApiResponse({ status: 200, type: PaginatedResponseDto })
  findAll(@Query() query: QueryUserDto) {
    return this.userService.findAll(query);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  me(@Req() req: Request & { user: { sub: string } }) {
    return this.userService.findMe(req.user.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user by id' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findOne(@Param('id') id: string) {
    return this.userService.findOne(id);
  }

  // Đặt TRƯỚC route param id — route literal nhiều segment, khớp đúng FE
  // ProfileService.updateUserIsNew: PATCH /users/user/isnew/:userId body {isNew}.
  @Patch('user/isnew/:userId')
  @UseGuards(SelfUserGuard)
  @ApiOperation({ summary: 'Update user isNew flag (FE tắt cờ "user mới" sau lần đầu vào app)' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  updateIsNew(@Param('userId') userId: string, @Body() payload: UpdateIsNewDto) {
    return this.userService.updateIsNew(userId, payload.isNew);
  }

  @Patch(':id')
  @UseGuards(SelfUserGuard)
  @ApiOperation({ summary: 'Update user' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  update(@Param('id') id: string, @Body() payload: UpdateUserDto) {
    return this.userService.update(id, payload);
  }

  @Patch(':id/avatar')
  @UseGuards(SelfUserGuard)
  @ApiOperation({ summary: 'Update avatar user' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseInterceptors(FileInterceptor('avatar', { limits: { fileSize: 5 * 1024 * 1024 } })) // P4: giới hạn 5MB avatar
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['avatar'],
      properties: {
        avatar: {
          type: 'string',
          format: 'binary',
          description: 'Avatar image file (JPEG, PNG, WebP - max 5MB)',
        },
      },
    },
  })
  async updateAvatarUser(
    @Param('id') userId: string,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }), // 5MB
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp)$/ }),
        ],
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      }),
    )
    file: Express.Multer.File,
  ): Promise<ApiResponseDto> {
    const result = await this.userService.updateAvatar(userId, file);
    return {
      success: true,
      data: result,
      message: 'Avatar updated successfully',
    };
  }

  @Patch(':id/balance')
  @UseGuards(SelfUserGuard)
  @ApiOperation({ summary: 'Update user balance' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  updateBalance(@Param('id') id: string, @Body() payload: UpdateBalanceDto) {
    return this.userService.updateBalance(id, payload);
  }

  @Patch(':id/time')
  @UseGuards(SelfUserGuard)
  @ApiOperation({ summary: 'Update user time' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  updateTime(@Param('id') id: string, @Body() payload: UpdateTimeDto) {
    return this.userService.updateTime(id, payload);
  }

  @Delete(':id')
  @UseGuards(SelfUserGuard)
  @ApiOperation({ summary: 'Delete user' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  remove(@Param('id') id: string) {
    return this.userService.remove(id);
  }

  @Delete(':id/hard-delete')
  @UseGuards(SelfUserGuard)
  @ApiOperation({ summary: 'Hard delete user and all related data' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  hardDelete(@Param('id') id: string) {
    return this.userService.hardDelete(id);
  }

  @Delete(':id/learning-progress')
  @UseGuards(SelfUserGuard)
  @ApiOperation({
    summary: 'Delete user learning progress (Evaluation, Learning, Speak, Roleplay, Freetalk)',
  })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  deleteLearningProgress(@Param('id') id: string) {
    return this.userService.deleteLearningProgress(id);
  }

  @Get(':id/owned-characters')
  @ApiOperation({ summary: 'Get user owned characters' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findOwnedCharacters(@Param('id') id: string) {
    return this.userService.findOwnedCharacters(id);
  }

  @Get(':id/selected-character')
  @ApiOperation({ summary: 'Get user selected character (includes nativeLanguage)' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findSelectedCharacter(@Param('id') id: string) {
    return this.userService.findSelectedCharacter(id);
  }

  @Get(':id/profile')
  @ApiOperation({ summary: 'Get user profile' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findProfile(@Param('id') id: string) {
    return this.userService.findProfile(id);
  }

  @Get(':id/survey')
  @ApiOperation({ summary: 'Get user survey + profile (combined)' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findSurvey(@Param('id') id: string) {
    return this.userService.findSurvey(id);
  }

  @Get(':id/feedbacks')
  @ApiOperation({ summary: 'Get user feedbacks' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findFeedbacks(@Param('id') id: string) {
    return this.userService.findFeedbacks(id);
  }

  @Get(':id/reports')
  @ApiOperation({ summary: 'Get user reports' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findReports(@Param('id') id: string) {
    return this.userService.findReports(id);
  }

  @Get(':id/sessions')
  @ApiOperation({ summary: 'Get user sessions' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findSessions(@Param('id') id: string) {
    return this.userService.findSessions(id);
  }
}
