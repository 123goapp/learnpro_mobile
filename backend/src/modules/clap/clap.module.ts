import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClapService } from './services/clap.service';
import { ClapController } from './clap.controller';
import { Clap } from './entities/clap.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Clap])],
  controllers: [ClapController],
  providers: [ClapService],
  exports: [ClapService],
})
export class ClapModule {}
