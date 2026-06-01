import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { AnalysisService } from '../services/analysis.service';
import { AnalyzeSentenceDto } from '../dtos/analyze-sentence.dto';
import { AnalyzeWordDto } from '../dtos/analyze-word.dto';
import { QueryAnalysisHistoryDto } from '../dtos/query-analysis-history.dto';

@ApiTags('analysis')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('analysis')
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  @Post('sentence')
  @ApiOperation({ summary: 'Analyze sentence text for speaking practice' })
  @ApiResponse({ status: 200 })
  analyzeSentence(@Body() payload: AnalyzeSentenceDto) {
    return this.analysisService.analyzeSentence(payload);
  }

  @Post('word')
  @ApiOperation({ summary: 'Analyze a single English word' })
  @ApiResponse({ status: 200 })
  analyzeWord(@Body() payload: AnalyzeWordDto) {
    return this.analysisService.analyzeWord(payload);
  }

  @Get('history')
  @ApiOperation({ summary: 'List analysis history' })
  @ApiResponse({ status: 200 })
  listHistory(@Query() query: QueryAnalysisHistoryDto) {
    return this.analysisService.listHistory(query);
  }

  @Get('history/:id')
  @ApiOperation({ summary: 'Get analysis history detail' })
  @ApiResponse({ status: 200 })
  getHistory(@Param('id') id: string) {
    return this.analysisService.getHistory(id);
  }
}
