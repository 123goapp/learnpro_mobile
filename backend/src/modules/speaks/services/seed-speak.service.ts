import { Injectable } from '@nestjs/common';
import { LearningLevel } from '@modules/learning/entities/level.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Level } from 'src/common/enums/level.enum';
import { DataSource, Repository } from 'typeorm';
import { Speak, TypeSpeak } from '../entities/speak.entity';
import { SpeakStep, SpeakStepContents } from '../entities/step.entity';
import { ImportSpeakCsvDto, ImportSpeakJsonDto } from '../dto/seed-speak.dto';
import { convertCsvToSpeakJson } from '@share/utils/export-json-speak.utils';
import * as path from 'path';
import { Character } from '@modules/character/entities/character.entity';

@Injectable()
export class SeedSpeakService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Speak) private readonly speakRepo: Repository<Speak>,
    @InjectRepository(SpeakStep) private readonly stepRepo: Repository<SpeakStep>,
    @InjectRepository(SpeakStepContents)
    private readonly contentRepo: Repository<SpeakStepContents>,
  ) {}

  async importFromJson(payload: ImportSpeakJsonDto) {
    const items = payload.items ?? [];
    return this.dataSource.transaction(async (manager) => {
      const speakRepo = manager.getRepository(Speak);
      const stepRepo = manager.getRepository(SpeakStep);
      const contentRepo = manager.getRepository(SpeakStepContents);
      const levelRepo = manager.getRepository(LearningLevel);
      const characterRepo = manager.getRepository(Character); // ✅ thêm

      // ✅ Query toàn bộ characters 1 lần duy nhất trước vòng lặp
      const allCharacters = await characterRepo.find({ select: ['name'] });

      const levelCache = new Map<string, LearningLevel>();
      const resolveLevel = async (src: Speak): Promise<LearningLevel> => {
        const levelEnum = this.resolveLevelEnumValue(src.levelId, src.typeLevel);
        const levelName = String(levelEnum);
        let level = levelCache.get(levelName);

        if (!level) {
          level =
            (await levelRepo.findOne({ where: { name: levelName } })) ??
            levelRepo.create({ name: levelName, description: '' });
          level = await levelRepo.save(level);
          levelCache.set(levelName, level);
        }

        return level;
      };

      const speaks: Speak[] = [];
      for (const item of items) {
        const src = item.speak;
        const level = await resolveLevel(src);

        const speak = speakRepo.create({
          title: src.title,
          description: src.description,
          typeLearning: TypeSpeak.SPEAK,
          typeGoal: src.typeGoal ?? null,
          typeLevel: src.typeLevel ?? null,
          words: src.words ?? 0,
          sentences: src.sentences ?? 0,
          icon: src.icon ?? null,
          userId: null,
          levelId: level.id,
          duration: src.duration ?? '',
          thumbnail: src.thumbnail ?? '',
          order: src.order ?? 0,
          steps: (src.steps ?? []).map((s) => {
            const step = stepRepo.create({
              order: s.order ?? null,
              example: s.example ?? '',
              speakContents: (s.speakContents ?? []).map((c) =>
                contentRepo.create({
                  language: c.language ?? 'en',
                  content: c.content,
                  meaning: c.meaning ?? null,
                  isEvaluation: c.isEvaluation ?? false,
                  // ✅ Build voices từ toàn bộ characters
                  //https://ai-learn.proxglobal.co/media/speak/voices/ID1_Item1_jay.mp3
                  voices: allCharacters.map((char) => ({
                    voiceName: char.name,
                    voiceUrl: `https://ai-learn.proxglobal.co/media/speak/voices/ID${src.order}_Item${s.order}_${char.name.trim().toLowerCase()}.mp3`,
                  })),
                }),
              ),
            });
            return step;
          }),
        });

        speaks.push(speak);
      }

      const saved = speaks.length > 0 ? await speakRepo.save(speaks) : [];
      return { count: saved.length };
    });
  }

  private resolveLevelEnumValue(levelId?: number, typeLevel?: string | null): Level {
    const numericLevel = Number(levelId);
    if (Object.values(Level).includes(numericLevel)) {
      return numericLevel as Level;
    }

    switch ((typeLevel ?? '').trim().toUpperCase()) {
      case 'A1':
        return Level.A1;
      case 'A2':
        return Level.A2;
      case 'B1':
        return Level.B1;
      case 'B2':
        return Level.B2;
      case 'C1':
        return Level.C1;
      case 'C2':
        return Level.C2;
      default:
        return Level.A1;
    }
  }

  async importFromCsv(payload: ImportSpeakCsvDto) {
    const filePath =
      payload.filePath && payload.filePath.trim().length > 0
        ? payload.filePath.trim()
        : 'data/DataSpeak_LearnPro.csv';
    const absolute = path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath);

    const items = convertCsvToSpeakJson(absolute);
    return this.importFromJson({ items });
  }
}
