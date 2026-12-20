import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService } from 'src/database/database.service';
import bcrypt from 'bcrypt';
import { OTPType, Prisma } from '@prisma/client';

@Injectable()
export class VerificationService {
  // Implement OTP generation, storage, and verification logic here
  constructor(private readonly databaseService: DatabaseService) {}

  async generateOtp(userId: string, type: OTPType): Promise<string> {
    const { otp, data } = await this.createOtpData(userId, type);
    await this.databaseService.verificationCode.create({ data });
    return otp;
  }

  async replaceOtp(userId: string, type: OTPType): Promise<string> {
    const { otp, data } = await this.createOtpData(userId, type);
    await this.databaseService.$transaction(
      [
        this.databaseService.verificationCode.deleteMany({
          where: { idUser: userId, type },
        }),
        this.databaseService.verificationCode.create({ data }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return otp;
  }

  private async createOtpData(idUser: string, type: OTPType) {
    const otp = crypto.randomInt(100000, 1000000).toString();
    const token = await bcrypt.hash(otp, 10);
    const expiration = new Date(Date.now() + 2 * 60 * 1000);
    return { otp, data: { idUser, type, token, expiration } };
  }

  async consumeResetOtp(idUser: string, idCode: string, password: string) {
    return this.databaseService.$transaction(async (tx) => {
      const record = await tx.verificationCode.findFirst({
        where: { idUser, type: OTPType.RESET_LINK },
        orderBy: { createdAt: 'desc' },
      });
      if (record?.idCode !== idCode) return false;

      const { count } = await tx.verificationCode.deleteMany({
        where: {
          idUser,
          idCode,
          type: OTPType.RESET_LINK,
          expiration: { gt: new Date() },
        },
      });
      if (count !== 1) return false;

      await tx.user.update({ where: { idUser }, data: { password } });
      await tx.verificationCode.deleteMany({
        where: {
          idUser,
          type: OTPType.RESET_LINK,
          createdAt: { lte: record.createdAt },
        },
      });
      return true;
    });
  }

  async getLatestOtp(userId: string) {
    return this.databaseService.verificationCode.findFirst({
      where: { idUser: userId, type: OTPType.OTP },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getLatestOtpResetPassword(userId: string) {
    return this.databaseService.verificationCode.findFirst({
      where: { idUser: userId, type: OTPType.RESET_LINK },
      orderBy: { createdAt: 'desc' },
    });
  }

  async compareOtp(otp: string, hashedOtp: string) {
    return bcrypt.compare(otp, hashedOtp);
  }

  async deleteAllOtp(id: string) {
    return this.databaseService.verificationCode.deleteMany({
      where: { idUser: id },
    });
  }
}
