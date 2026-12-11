import { Module } from '@nestjs/common';
import { WorkflowModule } from '../workflow/workflow.module';
import { EngagementController } from './engagement.controller';
import { EngagementService } from './engagement.service';

@Module({
  imports: [WorkflowModule],
  controllers: [EngagementController],
  providers: [EngagementService],
})
export class EngagementModule {}
