import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, eq, inArray, isNull, or } from 'drizzle-orm';
import { containsContactDetails, isAcceptablePseudonym, isUniqueViolation } from '../../common/content-rules';
import { CryptoService } from '../../common/crypto.service';
import { maskE164 } from '../../common/phone';
import { DB, Database } from '../../database/database.module';
import {
  blocks,
  connections,
  connectionTypes,
  countries,
  devices,
  interests,
  profiles,
  userConnectionTypes,
  userInterests,
  users,
} from '../../database/schema';
import { CallsService } from '../calls/calls.service';
import { RealtimeService } from '../realtime/realtime.gateway';
import { RegisterPushDto, UpdatePrivacyDto, UpdateProfileDto } from './dto/profile.dto';
import { PublicProfile, toPublicProfile } from './profile.view';

@Injectable()
export class ProfilesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly crypto: CryptoService,
    private readonly calls: CallsService,
    private readonly realtime: RealtimeService,
  ) {}

  /** Profil privé du propriétaire. Le numéro n'est renvoyé que masqué. */
  async getMe(userId: string) {
    const [row] = await this.db
      .select({ user: users, profile: profiles, dialCode: countries.dialCode })
      .from(users)
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .innerJoin(countries, eq(countries.code, users.countryCode))
      .where(eq(users.id, userId));
    if (!row) throw new NotFoundException();
    const [myInterests, myTypes] = await Promise.all([this.interestsOf(userId), this.typesOf(userId)]);
    const p = row.profile;
    return {
      id: userId,
      phoneMasked: maskE164(this.crypto.decrypt(row.user.phoneEncrypted), row.dialCode),
      countryCode: row.user.countryCode,
      plan: row.user.planCode,
      onboardingComplete: p.completedAt !== null,
      profile: {
        pseudonym: p.pseudonym,
        avatarPreset: p.avatarPreset,
        bio: p.bio,
        languages: p.languages,
        availabilityNote: p.availabilityNote,
      },
      privacy: {
        discoverable: p.discoverable,
        showAvailability: p.showAvailability,
        useLocation: p.useLocation,
        regionLabel: p.regionLabel,
        acceptVideo: p.acceptVideo,
        photoAfterMatch: p.photoAfterMatch,
      },
      interests: myInterests,
      connectionTypes: myTypes,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const patch: Partial<typeof profiles.$inferInsert> = { updatedAt: new Date() };
    if (dto.pseudonym !== undefined) {
      if (!isAcceptablePseudonym(dto.pseudonym) || containsContactDetails(dto.pseudonym)) {
        throw new BadRequestException(
          'Ce pseudonyme ne peut pas être utilisé : évitez les suites de chiffres, liens et noms de réseaux sociaux.',
        );
      }
      patch.pseudonym = dto.pseudonym;
      patch.pseudonymLower = dto.pseudonym.toLowerCase();
    }
    if (dto.bio !== undefined) {
      const bio = dto.bio.trim();
      if (containsContactDetails(bio)) {
        throw new BadRequestException(
          'La présentation ne peut pas contenir de numéro, de lien ou de compte de réseau social : BARODA fonctionne uniquement par appels.',
        );
      }
      patch.bio = bio === '' ? null : bio;
    }
    if (dto.availabilityNote !== undefined) {
      const note = dto.availabilityNote.trim();
      if (containsContactDetails(note)) throw new BadRequestException('Disponibilité invalide.');
      patch.availabilityNote = note === '' ? null : note;
    }
    if (dto.avatarPreset !== undefined) patch.avatarPreset = dto.avatarPreset;
    if (dto.languages !== undefined) patch.languages = dto.languages;

    try {
      await this.db.update(profiles).set(patch).where(eq(profiles.userId, userId));
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException('Ce pseudonyme est déjà pris.');
      throw e;
    }
    await this.refreshCompletion(userId);
    return this.getMe(userId);
  }

  async updatePrivacy(userId: string, dto: UpdatePrivacyDto) {
    if (dto.regionLabel !== undefined && containsContactDetails(dto.regionLabel)) {
      throw new BadRequestException('Zone invalide.');
    }
    const patch: Partial<typeof profiles.$inferInsert> = { ...dto, updatedAt: new Date() };
    if (dto.regionLabel !== undefined) patch.regionLabel = dto.regionLabel.trim() || null;
    await this.db.update(profiles).set(patch).where(eq(profiles.userId, userId));
    return this.getMe(userId);
  }

  async setInterests(userId: string, interestIds: number[]) {
    const valid = await this.db
      .select({ id: interests.id })
      .from(interests)
      .where(and(inArray(interests.id, interestIds), eq(interests.active, true)));
    if (valid.length !== interestIds.length) throw new BadRequestException("Centre d'intérêt inconnu.");
    await this.db.transaction(async (tx) => {
      await tx.delete(userInterests).where(eq(userInterests.userId, userId));
      await tx.insert(userInterests).values(interestIds.map((interestId) => ({ userId, interestId })));
    });
    await this.refreshCompletion(userId);
    return this.getMe(userId);
  }

  async setConnectionTypes(userId: string, typeIds: number[]) {
    const valid = await this.db
      .select({ id: connectionTypes.id })
      .from(connectionTypes)
      .where(and(inArray(connectionTypes.id, typeIds), eq(connectionTypes.active, true)));
    if (valid.length !== typeIds.length) throw new BadRequestException('Type de connexion inconnu.');
    await this.db.transaction(async (tx) => {
      await tx.delete(userConnectionTypes).where(eq(userConnectionTypes.userId, userId));
      await tx.insert(userConnectionTypes).values(typeIds.map((typeId) => ({ userId, typeId })));
    });
    await this.refreshCompletion(userId);
    return this.getMe(userId);
  }

  async registerPush(deviceId: string, dto: RegisterPushDto) {
    await this.db
      .update(devices)
      .set({ pushToken: dto.pushToken ?? null, voipToken: dto.voipToken ?? null, lastUsedAt: new Date() })
      .where(eq(devices.id, deviceId));
  }

  /** Suppression définitive : la cascade efface profil, appareils, sessions, intérêts, contacts et cœurs. */
  async deleteAccount(userId: string): Promise<void> {
    await this.calls.endAllFor(userId);
    await this.db.delete(users).where(eq(users.id, userId));
    this.realtime.disconnectUser(userId);
  }

  /**
   * Profil vu par un autre utilisateur. Invisible (404) si : compte suspendu, profil incomplet,
   * blocage dans un sens ou dans l'autre, ou profil masqué de la découverte sans connexion mutuelle.
   */
  async getPublicProfile(viewerId: string, targetId: string): Promise<PublicProfile> {
    if (viewerId === targetId) throw new NotFoundException('Profil introuvable.');
    const [row] = await this.db
      .select({ profile: profiles, status: users.status })
      .from(profiles)
      .innerJoin(users, eq(users.id, profiles.userId))
      .where(eq(profiles.userId, targetId));
    if (!row || row.status !== 'active' || row.profile.completedAt === null) {
      throw new NotFoundException('Profil introuvable.');
    }
    const [blocked] = await this.db
      .select({ n: count() })
      .from(blocks)
      .where(
        or(
          and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, targetId)),
          and(eq(blocks.blockerId, targetId), eq(blocks.blockedId, viewerId)),
        ),
      );
    if (blocked.n > 0) throw new NotFoundException('Profil introuvable.');
    if (!row.profile.discoverable && !(await this.areConnected(viewerId, targetId))) {
      throw new NotFoundException('Profil introuvable.');
    }
    const [theirInterests, theirTypes, mine] = await Promise.all([
      this.interestsOf(targetId),
      this.typesOf(targetId),
      this.interestsOf(viewerId),
    ]);
    return toPublicProfile(row.profile, theirInterests, theirTypes, new Set(mine.map((i) => i.id)));
  }

  private async areConnected(a: string, b: string): Promise<boolean> {
    const [userA, userB] = a < b ? [a, b] : [b, a];
    const [row] = await this.db
      .select({ id: connections.id })
      .from(connections)
      .where(and(eq(connections.userA, userA), eq(connections.userB, userB)));
    return Boolean(row);
  }

  private interestsOf(userId: string) {
    return this.db
      .select({ id: interests.id, name: interests.name })
      .from(userInterests)
      .innerJoin(interests, eq(interests.id, userInterests.interestId))
      .where(and(eq(userInterests.userId, userId), eq(interests.active, true)))
      .orderBy(asc(interests.categoryId), asc(interests.sort));
  }

  private typesOf(userId: string) {
    return this.db
      .select({ id: connectionTypes.id, name: connectionTypes.name })
      .from(userConnectionTypes)
      .innerJoin(connectionTypes, eq(connectionTypes.id, userConnectionTypes.typeId))
      .where(and(eq(userConnectionTypes.userId, userId), eq(connectionTypes.active, true)))
      .orderBy(asc(connectionTypes.sort));
  }

  /** Profil complet = pseudonyme + au moins 3 centres d'intérêt + au moins 1 type de connexion. */
  private async refreshCompletion(userId: string): Promise<void> {
    const [p] = await this.db.select({ pseudonym: profiles.pseudonym }).from(profiles).where(eq(profiles.userId, userId));
    const [ni] = await this.db.select({ n: count() }).from(userInterests).where(eq(userInterests.userId, userId));
    const [nt] = await this.db.select({ n: count() }).from(userConnectionTypes).where(eq(userConnectionTypes.userId, userId));
    const complete = Boolean(p?.pseudonym) && ni.n >= 3 && nt.n >= 1;
    if (complete) {
      await this.db
        .update(profiles)
        .set({ completedAt: new Date() })
        .where(and(eq(profiles.userId, userId), isNull(profiles.completedAt)));
    }
  }
}
