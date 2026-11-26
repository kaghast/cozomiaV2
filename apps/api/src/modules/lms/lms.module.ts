import { Module } from '@nestjs/common';
import { CrmModule, CrmWorkerModule } from '../crm/crm.module.js';
import { AssessLearnerController, AssessStaffController, PublicCertificateController } from './assess.controllers.js';
import { AssessmentsService } from './assessments.service.js';
import { AssignmentsService } from './assignments.service.js';
import { CertificatesService } from './certificates.service.js';
import { CurriculumService } from './curriculum.service.js';
import { DeliveryService, SessionReminderJob } from './delivery.service.js';
import { LearnerService } from './learner.service.js';
import { LmsAccess } from './lms-access.js';
import { LearnerController, LmsStaffController } from './lms.controllers.js';

const services = [LmsAccess, CurriculumService, LearnerService, DeliveryService, SessionReminderJob, CertificatesService, AssignmentsService, AssessmentsService];

@Module({ imports: [CrmModule], controllers: [LmsStaffController, LearnerController, AssessStaffController, AssessLearnerController, PublicCertificateController], providers: services, exports: [LmsAccess] })
export class LmsModule {}

/** Worker: live-session reminders. */
@Module({ imports: [CrmWorkerModule], providers: services })
export class LmsWorkerModule {}
