import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../user/entities/user.entity';
import { UserModule } from '../user/user.module';
import { CharacterController } from './controllers/character.controller';
import { SeedCharacterController } from './controllers/seed-character.controller';
import { Character } from './entities/character.entity';
import { UserCharacterOwnership } from './entities/user-character-ownership.entity';
import { CharacterService } from './services/character.service';
import { SeedCharacterService } from './services/seed-character.service';

@Module({
  imports: [TypeOrmModule.forFeature([Character, User, UserCharacterOwnership]), UserModule],
  controllers: [CharacterController, SeedCharacterController],
  providers: [CharacterService, SeedCharacterService],
  exports: [CharacterService],
})
export class CharacterModule {}
