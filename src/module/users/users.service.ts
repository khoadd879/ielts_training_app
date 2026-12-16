import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { hashPasswordHelper } from 'src/helpers/utils';
import { CreateAuthDto } from 'src/auth/dto/create-auth.dto';
import { VerificationService } from 'src/auth/verification/verification.service';
import { Level, OTPType } from '@prisma/client';
import { updateXpToNext } from 'src/core/utils/xp.util';
import { MailerService } from '@nestjs-modules/mailer';
import { CloudinaryService } from '../../cloudinary/cloudinary.service';
import { CreateUserGoogleDto } from './dto/create-user-google.dto';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly verificationService: VerificationService,
    private readonly mailerService: MailerService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  async create(createUserDto: CreateUserDto, file?: Express.Multer.File) {
    const {
      nameUser,
      email,
      password,
      phoneNumber,
      address,
      role,
      gender,
      accountType,
      level,
    } = createUserDto;

    let avatar = createUserDto.avatar;

    if (file) {
      const uploadResult = await this.cloudinaryService.uploadFile(file);
      avatar = uploadResult.secure_url;
    }

    const existingUser = await this.databaseService.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new BadRequestException('Email already in use');
    }

    // Hash the password before storing it
    const hashedPassword = await hashPasswordHelper(password);

    if (!level) throw new BadRequestException('Level not found');

    const xpUpdate = updateXpToNext(level);

    const data = await this.databaseService.user.create({
      data: {
        nameUser,
        email,
        password: hashedPassword,
        phoneNumber,
        address,
        avatar,
        role,
        gender,
        accountType,
        level,
        xpToNext: xpUpdate,
      },
    });
    return {
      message: 'User created successfully',
      data: {
        nameUser,
        email,
        phoneNumber,
        address,
        avatar,
        role,
        gender,
        accountType,
        level,
      },
      status: 200,
    };
  }

  async createGoogleAccount(createUserDto: CreateUserGoogleDto) {
    const {
      nameUser,
      email,
      password,
      phoneNumber,
      address,
      avatar,
      role,
      accountType,
      isActive,
    } = createUserDto;

    const existingUser = await this.databaseService.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new BadRequestException('Email already in use');
    }

    // Hash the password before storing it
    const hashedPassword = await hashPasswordHelper(password);

    const user = await this.databaseService.user.create({
      data: {
        nameUser,
        email,
        password: hashedPassword,
        phoneNumber,
        address,
        avatar,
        role,
        accountType,
        isActive,
      },
    });
    return user;
  }

  async findAll(pagination: { page: number; limit: number; skip: number }) {
    const { page, limit, skip } = pagination;
    const [data, total] = await this.databaseService.$transaction([
      this.databaseService.user.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          idUser: true,
          nameUser: true,
          email: true,
          phoneNumber: true,
          gender: true,
          level: true,
          accountType: true,
          role: true,
          avatar: true,
          isActive: true,
          createdAt: true,
        },
      }),
      this.databaseService.user.count(),
    ]);
    return {
      message: 'Users retrieved',
      data,
      status: 200,
      meta: { page, limit, total },
    };
  }

  async findOne(id: string) {
    const user = await this.databaseService.user.findUnique({
      where: { idUser: id },
      omit: {
        password: true,
      },
    });
    if (!user) {
      return { message: 'User not found', data: null, status: 404 };
    }
    return { message: 'User retrieved successfully', data: user, status: 200 };
  }

  async findByEmail(email: string) {
    return await this.databaseService.user.findUnique({ where: { email } });
  }

  async update(
    id: string,
    updateUserDto: UpdateUserDto,
    file?: Express.Multer.File,
  ) {
    const {
      nameUser,
      email,
      phoneNumber,
      address,
      accountType,
      role,
      gender,
      level,
      isActive,
    } = updateUserDto;
    let avatar = updateUserDto.avatar;

    // Nếu có file upload, upload lên Cloudinary và lấy link
    if (file) {
      const uploadResult = await this.cloudinaryService.uploadFile(file);
      avatar = uploadResult.secure_url;
    }

    const xpUpdate = level ? updateXpToNext(level) : undefined;

    const user = await this.databaseService.user.update({
      where: { idUser: id },
      data: {
        ...(nameUser !== undefined && { nameUser }),
        ...(email !== undefined && { email }),
        ...(phoneNumber !== undefined && { phoneNumber }),
        ...(accountType !== undefined && { accountType }),
        ...(address !== undefined && { address }),
        ...(role !== undefined && { role }),
        ...(avatar !== undefined && { avatar }),
        ...(gender !== undefined && { gender }),
        ...(level != null && { level }),
        ...(xpUpdate !== undefined && { xpToNext: xpUpdate }),
        ...(isActive !== undefined && { isActive }),
      },
    });
    return {
      message: 'User updated successfully',
      data: {
        idUser: user.idUser,
        nameUser: user.nameUser,
        email: user.email,
        phoneNumber: user.phoneNumber,
        accountType: user.accountType,
        address: user.address,
        role: user.role,
        avatar: user.avatar,
        gender: user.gender,
        level: user.level,
        isActive: user.isActive,
      },
      status: 200,
    };
  }

  async remove(idUser: string) {
    try {
      const user = await this.databaseService.user.findUnique({
        where: { idUser: idUser },
      });

      if (!user) {
        throw new BadRequestException('User not found');
      }

      await this.databaseService.$transaction(async (tx) => {
        await tx.user.delete({
          where: { idUser: idUser },
        });
      });

      return {
        message: 'User and all related data deleted successfully',
        status: 200,
      };
    } catch (error) {
      this.logger.error('Error deleting user:', error);
      const message = error instanceof Error ? error.message : String(error);
      throw new BadRequestException(message || 'Could not delete user');
    }
  }

  async handleRegister(registerDto: CreateAuthDto) {
    const { email, password, confirmPassword } = registerDto;
    // Check if email already exists
    const existingUser = await this.findByEmail(email);

    if (existingUser && existingUser.isActive === true) {
      throw new BadRequestException('Email already in use');
    }

    if (password !== confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    // Nếu user đã tồn tại nhưng chưa kích hoạt, xóa user cũ và các OTP liên quan
    if (existingUser && existingUser.isActive === false) {
      await this.verificationService.deleteAllOtp(existingUser.idUser);
      await this.databaseService.user.delete({
        where: { idUser: existingUser.idUser },
      });
    }

    //hash password
    const hashedPassword = await hashPasswordHelper(password);

    const user = await this.databaseService.user.create({
      data: {
        email,
        password: hashedPassword,
        isActive: false,
      },
    });
    const otp = await this.verificationService.generateOtp(
      user.idUser,
      OTPType.OTP,
    );

    await this.sendRegistrationOtpMail(user.email, otp);

    return {
      message: 'User registered successfully. Please check email for OTP.',
      data: {
        idUser: user.idUser,
      },
      status: 200,
    };
  }
  async sendRegistrationOtpMail(email: string, otp: string) {
    await this.mailerService.sendMail({
      to: email,
      subject: 'Mã Đăng Nhập',
      html: `
        <div style="background:#f5f5f5;padding:24px 0;">
          <div style="max-width:420px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden;">
            <div style="background:#e5e5e5;padding:24px 0;text-align:center;">
              <h2 style="margin:0;font-size:28px;font-weight:600;">Mã Đăng Nhập</h2>
            </div>
            <div style="padding:32px 24px;text-align:center;">
              <p style="font-size:16px;">Đây là mã đăng nhập của bạn:</p>
              <div style="font-size:36px;letter-spacing:12px;font-weight:bold;margin:16px 0 8px 0;">
                ${otp}
              </div>
              <p style="color:#888;font-size:14px;">Mã này sẽ sớm hết hạn.</p>
            </div>
          </div>
        </div>
      `,
    });
  }

  async activateUser(idUser: string) {
    const data = await this.databaseService.user.update({
      where: { idUser },
      data: { isActive: true },
    });

    return { message: 'User activated successfully', data, status: 200 };
  }

  async sendResetPasswordMail(email: string, otp: string) {
    await this.mailerService.sendMail({
      to: `${email}`,
      subject: 'Đặt lại mật khẩu',
      html: `
        <div style="background:#f5f5f5;padding:24px 0;">
          <div style="max-width:420px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden;">
            <div style="background:#e5e5e5;padding:24px 0;text-align:center;">
              <h2 style="margin:0;font-size:28px;font-weight:600;">Đặt lại mật khẩu</h2>
            </div>
            <div style="padding:32px 24px;text-align:center;">
              <p style="font-size:16px;">Mã xác thực đặt lại mật khẩu của bạn:</p>
              <div style="font-size:36px;letter-spacing:12px;font-weight:bold;margin:16px 0 8px 0;">
                ${otp}
              </div>
              <p style="color:#888;font-size:14px;">Mã này sẽ sớm hết hạn.</p>
            </div>
          </div>
        </div>
      `,
    });

    return {
      message: 'Reset password email sent',
      data: {
        email: email,
      },
      status: 200,
    };
  }

  async updatePassword(idUser: string, hashedPassword: string) {
    const data = await this.databaseService.user.update({
      where: { idUser },
      data: { password: hashedPassword },
    });
    return { message: 'Password updated successfully', data, status: 200 };
  }

  // Xoá user không hoạt động trong một khoảng thời gian (theo ngày)
  async deleteInactiveUsersOlderThan(days: number) {
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const { count } = await this.databaseService.user.deleteMany({
      where: {
        isActive: false,
        createdAt: { lt: cutoff },
      },
    });
    return count;
  }
}
