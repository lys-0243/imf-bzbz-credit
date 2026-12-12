import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { Equals, IsBoolean, IsString, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { CurrentUser } from '../identity/current-user.decorator';
import { JwtAuthGuard } from '../identity/jwt-auth.guard';
import { Roles, RolesGuard } from '../identity/roles.guard';
import { EngagementService } from './engagement.service';

class SignerActeDto {
  @ApiProperty({ example: 'Nadine Ilunga', description: 'Nom complet de l’agent, tapé comme signature' })
  @IsString()
  @MaxLength(200)
  nomSignataire!: string;

  @ApiProperty({ example: true, description: 'Case « Lu et approuvé » cochée' })
  @IsBoolean()
  @Equals(true)
  luEtApprouve!: boolean;
}

@ApiTags('engagement')
@ApiBearerAuth()
@Controller('agent/dossiers/:id/engagement')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.AGENT)
export class EngagementController {
  constructor(private readonly engagement: EngagementService) {}

  @Get()
  @ApiOperation({
    summary: 'Acte d’engagement du dossier',
    description: 'Projet d’acte à signer (état ENGAGEMENT) ou acte déjà signé par l’agent connecté.',
  })
  @ApiParam({ name: 'id', description: 'ID du dossier' })
  lire(@CurrentUser() user: { id: string; role: Role }, @Param('id') id: string) {
    return this.engagement.lire(user, id);
  }

  @Post('signer')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Signer l’acte d’engagement',
    description:
      'L’agent accepte le dossier : acte figé et horodaté, passage ENGAGEMENT → AFFECTE. ' +
      'Aucun travail n’est possible sur le dossier avant cette signature.',
  })
  @ApiParam({ name: 'id', description: 'ID du dossier' })
  @ApiResponse({ status: 403, description: 'Nom ne correspondant pas au compte, ou dossier d’un autre agent' })
  @ApiResponse({ status: 409, description: 'Acte déjà signé' })
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  signer(
    @CurrentUser() user: { id: string; role: Role },
    @Param('id') id: string,
    @Body() dto: SignerActeDto,
    @Req() req: Request,
  ) {
    return this.engagement.signer(user, id, dto, { ip: req.ip ?? null, userAgent: req.get('user-agent') ?? null });
  }
}
