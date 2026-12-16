import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { UsersService } from '../module/users/users.service';
import { comparePasswordHelper, hashPasswordHelper } from 'src/helpers/utils';
import { JwtService } from '@nestjs/jwt';
import { CreateAuthDto } from './dto/create-auth.dto';
import { VerificationService } from './verification/verification.service';
import { OTPType, User } from '@prisma/client';
import { CreateUserGoogleDto } from 'src/module/users/dto/create-user-google.dto';
import { ConfigService } from '@nestjs/config';

type UserWithPassword = User & { password: string };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private readonly verificationService: VerificationService,
    private readonly configService: ConfigService,
  ) {}

  async validateUser(
    email: string,
    pass: string,
  ): Promise<UserWithPassword | null> {
    const user = (await this.usersService.findByEmail(
      email,
    )) as UserWithPassword | null;

    if (!user) return null;

    const isValidPassword = await comparePasswordHelper(pass, user.password);

    if (!isValidPassword) return null;

    return user;
  }

  async login(user: UserWithPassword) {
    const payload = { email: user.email, sub: user.idUser, role: user.role };

    if (user.isActive === false) {
      throw new BadRequestException('Account is not activated');
    }

    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('JWT_SECRET'),
      expiresIn: (this.configService.get<string>('JWT_ACCESS_TOKEN_EXPIRED') ??
        '30m') as `${number}${'s' | 'm' | 'h' | 'd'}`,
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      expiresIn: (this.configService.get<string>('JWT_REFRESH_TOKEN_EXPIRED') ??
        '7d') as `${number}${'s' | 'm' | 'h' | 'd'}`,
    });

    return {
      message: 'Login successful',
      data: {
        user: {
          idUser: user.idUser,
          role: user.role,
        },
        access_token: accessToken,
        refresh_token: refreshToken,
      },
      status: 200,
    };
  }

  handleRegister = async (registerDto: CreateAuthDto) => {
    return await this.usersService.handleRegister(registerDto);
  };

  async verifyOtp(email: string, otp: string) {
    const user = await this.usersService.findByEmail(email);
    if (!user) throw new BadRequestException('User not found');

    // Lấy OTP mới nhất của user
    const otpRecord = await this.verificationService.getLatestOtp(user.idUser);
    if (!otpRecord) throw new BadRequestException('OTP not found');

    // Kiểm tra hạn OTP
    if (otpRecord.expiration < new Date()) {
      throw new BadRequestException('OTP expired');
    }

    // So sánh OTP
    const isMatch = await this.verificationService.compareOtp(
      otp,
      otpRecord.token,
    );
    if (!isMatch) throw new BadRequestException('OTP incorrect');

    // Kích hoạt tài khoản
    await this.usersService.activateUser(user.idUser);

    return { message: 'Account activated successfully', status: 200 };
  }

  async resendOtp(email: string, type: OTPType) {
    const user = await this.usersService.findByEmail(email);
    if (!user) throw new BadRequestException('User not found');

    if (type === OTPType.RESET_LINK) {
      await this.sendPasswordResetOtp(user);
    } else {
      if (user.isActive) {
        throw new BadRequestException('Account is already activated');
      }
      const otp = await this.verificationService.replaceOtp(
        user.idUser,
        OTPType.OTP,
      );
      await this.usersService.sendRegistrationOtpMail(user.email, otp);
    }

    return { message: 'OTP resent successfully', status: 200 };
  }

  async forgotPassword(email: string) {
    const user = await this.usersService.findByEmail(email);
    if (!user) throw new BadRequestException('User not found');
    await this.sendPasswordResetOtp(user);
    return { message: 'Reset password link sent to email', status: 200 };
  }

  private async sendPasswordResetOtp(user: User) {
    if (!user.isActive)
      throw new BadRequestException('Account is not activated');
    const otp = await this.verificationService.replaceOtp(
      user.idUser,
      OTPType.RESET_LINK,
    );
    await this.usersService.sendResetPasswordMail(user.email, otp);
  }

  private async validateResetOtp(idUser: string, otp: string) {
    if (typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
      throw new BadRequestException('A six-digit OTP is required');
    }

    const otpRecord =
      await this.verificationService.getLatestOtpResetPassword(idUser);
    if (!otpRecord || otpRecord.expiration <= new Date()) {
      throw new BadRequestException('OTP is invalid or expired');
    }
    if (!(await this.verificationService.compareOtp(otp, otpRecord.token))) {
      throw new BadRequestException('OTP is invalid or expired');
    }
    return otpRecord;
  }

  async checkOTP(email: string, otp: string) {
    const user = await this.usersService.findByEmail(email);
    if (!user?.isActive) throw new BadRequestException('User not found');
    await this.validateResetOtp(user.idUser, otp);
    return { message: 'OTP is valid', status: 200 };
  }

  async resetPassword(
    email: string,
    otp: string,
    newPassword: string,
    confirmPassword: string,
  ) {
    const user = await this.usersService.findByEmail(email);
    if (!user?.isActive) throw new BadRequestException('User not found');
    if (
      typeof newPassword !== 'string' ||
      !newPassword ||
      newPassword !== confirmPassword
    ) {
      throw new BadRequestException('Passwords do not match');
    }

    const otpRecord = await this.validateResetOtp(user.idUser, otp);
    const hashedPassword = await hashPasswordHelper(newPassword);
    const consumed = await this.verificationService.consumeResetOtp(
      user.idUser,
      otpRecord.idCode,
      hashedPassword,
    );
    if (!consumed) throw new BadRequestException('OTP is invalid or expired');

    return { message: 'Password reset successfully', status: 200 };
  }

  //introspect token
  async introspectToken(token: string) {
    const secrets = [
      this.configService.get<string>('JWT_SECRET'),
      this.configService.get<string>('JWT_REFRESH_SECRET'),
    ].filter(Boolean) as string[];

    for (const secret of secrets) {
      try {
        const decoded = this.jwtService.verify(token, { secret });
        return {
          message: 'Token is active',
          data: {
            active: true,
          },
          status: 200,
        };
      } catch (e) {
        this.logger.debug(`Token verification failed with secret`);
      }
    }

    return {
      message: 'Token is inactive',
      data: { active: false },
      status: 200,
    };
  }

  async refreshTokens(refreshToken: string) {
    try {
      const decoded = this.jwtService.verify(refreshToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      });

      const payload = {
        email: decoded.email,
        sub: decoded.sub,
        role: decoded.role,
      };

      const newAccessToken = this.jwtService.sign(payload, {
        secret: this.configService.get<string>('JWT_SECRET'),
        expiresIn: (this.configService.get<string>(
          'JWT_ACCESS_TOKEN_EXPIRED',
        ) ?? '30m') as `${number}${'s' | 'm' | 'h' | 'd'}`,
      });

      return {
        message: 'Token refreshed',
        data: { access_token: newAccessToken },
        status: 200,
      };
    } catch (e) {
      throw new BadRequestException('Refresh token is invalid or expired');
    }
  }

  //validate google user
  async validateGoogleUser(googleUser: CreateUserGoogleDto) {
    const user = await this.usersService.findByEmail(googleUser.email);
    if (user) return user;
    return await this.usersService.createGoogleAccount(googleUser);
  }
}
