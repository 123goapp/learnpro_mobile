import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Clap } from '../entities/clap.entity';
import { ClapQueryDto, CreateClapDto, UpdateClapDto } from '../dtos/clap.dto';
import { Response } from 'express';
import { Parser } from 'json2csv';
import { toUtcFromVietnam } from '../../../share/utils/date';
// import moment from 'moment-timezone';

@Injectable()
export class ClapService {
  constructor(
    @InjectRepository(Clap)
    private readonly clapRepository: Repository<Clap>,
  ) {}

  // Create a new clap entry
  async create(createClapDto: CreateClapDto): Promise<Clap> {
    const clap = this.clapRepository.create(createClapDto);
    return await this.clapRepository.save(clap);
  }

  async exportFile(data: Clap[], res: Response): Promise<void> {
    const fields = [
      { label: 'No', value: 'id' },
      { label: 'Date', value: 'date' },
      { label: 'Country', value: 'country' },
      { label: 'Screen', value: 'screen' },
      { label: 'Time', value: 'time' },
    ];

    // const convertedData = data.map((item) => ({
    //   ...item,
    //   createdAt: moment(item.createdAt)
    //     .tz('Asia/Bangkok') // GMT+7 timezone
    //     .format('DD/MM/YYYY HH:mm:ss'),
    // }));

    try {
      const opts = {
        fields,
        header: true,
        delimiter: ';',
      };
      const parser = new Parser(opts);

      const csv = parser.parse(data);

      const csvWithBom = '\uFEFF' + csv;

      const buffer = Buffer.from(csvWithBom, 'utf8');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename=clap.csv');

      res.send(buffer);
    } catch (err) {
      console.error('Error generating CSV', err);
      res.status(500).send('Error generating CSV');
    }
  }

  // // Get a list of all clap entries

  async findAll(filter: ClapQueryDto): Promise<Clap[]> {
    const queryBuilder = this.clapRepository.createQueryBuilder('clap');

    if (filter) {
      if (filter.startDate && filter.endDate) {
        const startDate = toUtcFromVietnam(filter.startDate);
        const endDate = toUtcFromVietnam(filter.endDate, true);

        queryBuilder.andWhere('clap.createdAt BETWEEN :startDate AND :endDate', {
          startDate,
          endDate,
        });
      } else if (filter.startDate) {
        const startDate = toUtcFromVietnam(filter.startDate);
        queryBuilder.andWhere('clap.createdAt >= :startDate', {
          startDate,
        });
      } else if (filter.endDate) {
        const endDate = toUtcFromVietnam(filter.endDate, true);
        queryBuilder.andWhere('clap.createdAt <= :endDate', {
          endDate,
        });
      }
      if (filter.country) {
        queryBuilder.andWhere('clap.country = :country', {
          country: filter.country,
        });
      }
      if (filter.screen) {
        queryBuilder.andWhere('clap.screen = :screen', {
          screen: filter.screen,
        });
      }
      if (filter.time) {
        queryBuilder.andWhere('clap.time = :time', {
          time: filter.time,
        });
      }
    }

    return await queryBuilder.orderBy('clap.id', 'DESC').getMany();
  }

  // Get a specific clap entry by ID
  async findOne(id: number): Promise<Clap> {
    const clap = await this.clapRepository.findOneBy({ id });
    if (!clap) {
      throw new NotFoundException(`Clap with ID ${id} not found`);
    }
    return clap;
  }

  // Update a specific clap entry by ID
  async update(id: number, updateClapDto: UpdateClapDto): Promise<Clap> {
    const clap = await this.findOne(id);
    Object.assign(clap, updateClapDto);
    return await this.clapRepository.save(clap);
  }

  // Delete a specific clap entry by ID
  async remove(id: number): Promise<void> {
    const clap = await this.findOne(id);
    await this.clapRepository.remove(clap);
  }
}
