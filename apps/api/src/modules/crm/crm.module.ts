import { Module } from '@nestjs/common';
import { ActivityService } from './activity.service.js';
import { ActivityController, CompaniesController, ContactsController, LeadsController, WorkController } from './crm.controllers.js';
import { ContactsService } from './contacts.service.js';
import { CrmSyncService } from './crm-sync.service.js';
import { LeadsService } from './leads.service.js';
import { SearchService } from './search.service.js';
import { WorkService } from './work.service.js';

const services = [ActivityService, ContactsService, LeadsService, WorkService, SearchService, CrmSyncService];

@Module({
  controllers: [ContactsController, CompaniesController, LeadsController, WorkController, ActivityController],
  providers: services,
  exports: [ActivityService, ContactsService, LeadsService],
})
export class CrmModule {}

/** Worker side: outbox subscribers (CrmSyncService) and their dependencies, no HTTP. */
@Module({ providers: [ActivityService, ContactsService, LeadsService, CrmSyncService], exports: [ActivityService, ContactsService] })
export class CrmWorkerModule {}
