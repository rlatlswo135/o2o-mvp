import { Module } from '@nestjs/common';

import { TransactionModule } from '@/shared/transaction/transaction.module.js';

import { CustomersModule } from '../customers/customers.module.js';
import { StaffModule } from '../staff/staff.module.js';
import { TreatmentsModule } from '../treatments/treatments.module.js';
import { ReservationsController } from './reservations.controller.js';
import { ReservationsRepository } from './reservations.repository.js';
import { ReservationsService } from './reservations.service.js';

@Module({
  imports: [CustomersModule, StaffModule, TreatmentsModule, TransactionModule],
  controllers: [ReservationsController],
  providers: [ReservationsService, ReservationsRepository],
})
export class ReservationsModule {}
