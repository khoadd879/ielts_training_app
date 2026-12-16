import { OTPType } from '@prisma/client';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('password reset', () => {
  const email = 'member@example.com';
  const otp = '123456';
  const password = 'new-password';
  let users;
  let verification;
  let service: AuthService;

  beforeEach(() => {
    users = {
      findByEmail: jest
        .fn()
        .mockResolvedValue({ idUser: 'u1', email, isActive: true }),
      sendResetPasswordMail: jest.fn(),
      updatePassword: jest.fn(),
    };
    verification = {
      getLatestOtpResetPassword: jest.fn().mockResolvedValue({
        idCode: 'reset1',
        token: 'hashed-otp',
        expiration: new Date(Date.now() + 60000),
      }),
      compareOtp: jest.fn().mockResolvedValue(true),
      replaceOtp: jest.fn().mockResolvedValue(otp),
      generateOtp: jest.fn().mockResolvedValue(otp),
      deleteAllOtp: jest.fn(),
      consumeResetOtp: jest.fn().mockResolvedValue(true),
    };
    service = new AuthService(users, null, verification, null);
  });

  const reset = (service: AuthService, code: string) => {
    const controller = new AuthController(service, null);
    return controller.resetPassword({
      email,
      otp: code,
      newPassword: password,
      confirmPassword: password,
    });
  };

  it('requires a reset OTP', async () => {
    await expect(reset(service, undefined)).rejects.toThrow();
    expect(verification.consumeResetOtp).not.toHaveBeenCalled();
  });

  it('rejects an incorrect OTP', async () => {
    verification.compareOtp.mockResolvedValue(false);
    await expect(reset(service, '654321')).rejects.toThrow();
    expect(verification.consumeResetOtp).not.toHaveBeenCalled();
  });

  it('rejects an expired OTP', async () => {
    verification.getLatestOtpResetPassword.mockResolvedValue({
      expiration: new Date(0),
    });
    await expect(reset(service, otp)).rejects.toThrow();
    expect(verification.consumeResetOtp).not.toHaveBeenCalled();
  });

  it('validates the supplied code against the hash and fails if the code was already consumed', async () => {
    verification.consumeResetOtp
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    await expect(reset(service, otp)).resolves.toMatchObject({ status: 200 });
    await expect(reset(service, otp)).rejects.toThrow();
    expect(verification.compareOtp).toHaveBeenCalledWith(otp, 'hashed-otp');
    expect(verification.consumeResetOtp).toHaveBeenCalledWith(
      'u1',
      'reset1',
      expect.any(String),
    );
    expect(users.updatePassword).not.toHaveBeenCalled();
  });

  it('emails a replacement reset OTP without returning it', async () => {
    const response = await service.resendOtp(email, OTPType.RESET_LINK);
    expect(verification.replaceOtp).toHaveBeenCalledWith(
      'u1',
      OTPType.RESET_LINK,
    );
    expect(users.sendResetPasswordMail).toHaveBeenCalledWith(email, otp);
    expect(JSON.stringify(response)).not.toContain(otp);
  });
});
