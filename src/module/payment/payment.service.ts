import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentStatus } from '@prisma/client';
import { DatabaseService } from 'src/database/database.service';
import { CreditsService } from '../credits/credits.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { VnpayUtils } from './payment.utils';

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);
  private readonly vnpTmnCode: string;
  private readonly vnpHashSecret: string;
  private readonly vnpReturnUrl: string;
  private readonly vnpIpnUrl: string;
  private readonly isSandbox: boolean;

  // VNPay endpoints
  private readonly VNP_URL: string;
  private readonly VNP_API_URL =
    'https://sandbox.vnpaytest.vn/merchant_webapi/api/transaction';

  constructor(
    private readonly configService: ConfigService,
    private readonly db: DatabaseService,
    private readonly creditsService: CreditsService,
    private readonly subscriptionService: SubscriptionService,
  ) {
    this.vnpTmnCode = this.configService.get('VNPAY_TMN_CODE') ?? '';
    this.vnpHashSecret = this.configService.get('VNPAY_HASH_SECRET') ?? '';
    this.VNP_URL =
      this.configService.get('VNPAY_URL') ||
      'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html';
    this.vnpReturnUrl = this.configService.get('VNPAY_RETURN_URL') ?? '';
    this.vnpIpnUrl = this.configService.get('VNPAY_IPN_URL') ?? '';
    this.isSandbox = this.configService.get('VNPAY_SANDBOX', 'true') === 'true';

    if (!this.vnpTmnCode || !this.vnpHashSecret || !this.vnpReturnUrl) {
      this.logger.error(
        'VNPay env vars missing: VNPAY_TMN_CODE / VNPAY_HASH_SECRET / VNPAY_RETURN_URL',
      );
    }
  }

  /**
   * Create VNPay payment URL for a credit or subscription package.
   *
   * Persists a PENDING PaymentTransaction row that is the source of truth
   * for everything that follows (return URL, IPN, reconciliation).
   */
  async createPaymentUrl(params: {
    idUser: string;
    idPackage: string;
    packageType: 'CREDIT' | 'SUBSCRIPTION';
    ipAddress: string;
    bankCode?: string;
  }): Promise<{
    paymentUrl: string;
    idTransaction: string;
    vnpTxnRef: string;
  }> {
    const { idUser, idPackage, packageType, ipAddress, bankCode } = params;

    // 1. Look up package + price from DB (no client-supplied amount)
    let amount: number;
    let orderInfo: string;
    let idCreditPackage: string | null = null;
    let idSubscriptionPackage: string | null = null;

    if (packageType === 'CREDIT') {
      const pkg = await this.db.creditPackage.findUnique({
        where: { idPackage },
      });
      if (!pkg || !pkg.isActive) {
        throw new NotFoundException('Credit package not found or inactive');
      }
      amount = pkg.price;
      orderInfo = `Mua ${pkg.creditAmount} credits - ${pkg.name}`;
      idCreditPackage = pkg.idPackage;
    } else {
      const pkg = await this.db.subscriptionPackage.findUnique({
        where: { idPackage },
      });
      if (!pkg || !pkg.isActive) {
        throw new NotFoundException(
          'Subscription package not found or inactive',
        );
      }
      amount = pkg.price;
      orderInfo = `Goi ${pkg.name}`;
      idSubscriptionPackage = pkg.idPackage;
    }

    if (amount <= 0) {
      throw new BadRequestException('Package price must be > 0');
    }

    // 2. Persist PENDING transaction (single source of truth)
    const now = new Date();
    const expireDate = new Date(now.getTime() + 15 * 60 * 1000); // 15 min
    const vnpTxnRef = `${packageType}_${idUser.slice(0, 8)}_${Date.now()}`;

    const tx = await this.db.paymentTransaction.create({
      data: {
        idUser,
        packageType,
        idCreditPackage,
        idSubscriptionPackage,
        amount,
        paymentMethod: 'VNPAY',
        status: 'PENDING',
        vnpTxnRef,
        ipAddress,
      },
    });

    // 3. Build VNPay params
    const vnpParams: Record<string, string | number> = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: this.vnpTmnCode,
      vnp_Amount: Math.round(amount * 100),
      vnp_CurrCode: 'VND',
      vnp_Locale: 'vn',
      vnp_IpAddr: ipAddress,
      vnp_OrderInfo: orderInfo,
      vnp_OrderType: 'topup',
      vnp_ReturnUrl: this.vnpReturnUrl,
      vnp_ExpireDate: this.formatDate(expireDate),
      vnp_TxnRef: vnpTxnRef,
      vnp_CreateDate: this.formatDate(now),
    };

    if (bankCode) {
      vnpParams['vnp_BankCode'] = bankCode;
    }

    // 4. Sign + build URL using identical encoding scheme
    vnpParams['vnp_SecureHash'] = VnpayUtils.generateSignature(
      vnpParams,
      this.vnpHashSecret,
    );

    const queryString = Object.keys(vnpParams)
      .map(
        (k) =>
          `${VnpayUtils.encode(k)}=${VnpayUtils.encode(String(vnpParams[k]))}`,
      )
      .join('&');
    const paymentUrl = `${this.VNP_URL}?${queryString}`;

    return { paymentUrl, idTransaction: tx.idTransaction, vnpTxnRef };
  }

  /**
   * Verify the browser callback and provision when the merchant has no IPN.
   * The displayed result comes from the persisted order.
   */
  async handleVnpayReturn(query: Record<string, string>): Promise<{
    success: boolean;
    status: PaymentStatus;
    message: string;
    vnpTxnRef?: string;
    amount?: number;
  }> {
    if (
      !this.vnpHashSecret ||
      !VnpayUtils.verifySignature(query, this.vnpHashSecret)
    ) {
      return { success: false, status: 'FAILED', message: 'Invalid signature' };
    }

    const vnpTxnRef = query['vnp_TxnRef'];
    if (!vnpTxnRef) {
      return { success: false, status: 'FAILED', message: 'Order not found' };
    }
    const payment = await this.db.paymentTransaction.findUnique({
      where: { vnpTxnRef },
    });
    if (!payment) {
      return { success: false, status: 'FAILED', message: 'Order not found' };
    }
    if (String(Math.round(payment.amount * 100)) !== query['vnp_Amount']) {
      return { success: false, status: 'FAILED', message: 'Invalid amount' };
    }

    let persisted = payment;
    if (
      payment.status === 'PENDING' &&
      query['vnp_ResponseCode'] &&
      query['vnp_TransactionStatus']
    ) {
      await this.handleVnpayIpn(query);
      persisted =
        (await this.db.paymentTransaction.findUnique({
          where: { vnpTxnRef },
        })) ?? payment;
    }

    return {
      success: persisted.status === 'SUCCESS',
      status: persisted.status,
      message:
        persisted.status === 'SUCCESS'
          ? 'Payment successful'
          : persisted.status === 'PENDING'
            ? 'Payment confirmation pending'
            : (persisted.errorMessage ?? 'Payment unsuccessful'),
      vnpTxnRef,
      amount: persisted.amount,
    };
  }

  async getPaymentStatus(idUser: string, vnpTxnRef: string) {
    const payment = await this.db.paymentTransaction.findUnique({
      where: { vnpTxnRef, idUser },
      select: { status: true, packageType: true, vnpResponseCode: true },
    });
    if (!payment) throw new NotFoundException('Order not found');
    return payment;
  }

  /**
   * Confirm the order and grant the purchase in one database transaction.
   * A failed grant rolls back the claim so VNPay can retry.
   */
  async handleVnpayIpn(
    query: Record<string, string>,
  ): Promise<{ RspCode: string; Message: string }> {
    if (
      !this.vnpHashSecret ||
      !VnpayUtils.verifySignature(query, this.vnpHashSecret)
    ) {
      return { RspCode: '97', Message: 'Invalid signature' };
    }

    const vnpTxnRef = query['vnp_TxnRef'];
    const responseCode = query['vnp_ResponseCode'];
    const transactionStatus = query['vnp_TransactionStatus'];
    if (!vnpTxnRef) return { RspCode: '01', Message: 'Order not found' };
    if (!responseCode || !transactionStatus) {
      return { RspCode: '99', Message: 'Incomplete callback' };
    }

    try {
      return await this.db.$transaction(async (tx) => {
        const payment = await tx.paymentTransaction.findUnique({
          where: { vnpTxnRef },
        });
        if (!payment) return { RspCode: '01', Message: 'Order not found' };
        if (String(Math.round(payment.amount * 100)) !== query['vnp_Amount']) {
          return { RspCode: '04', Message: 'Invalid amount' };
        }
        if (payment.status !== 'PENDING') {
          return { RspCode: '02', Message: 'Order already confirmed' };
        }

        // The conditional update locks the row until commit. Old claims on
        // orders still marked PENDING are eligible for retry.
        const now = new Date();
        const { count } = await tx.paymentTransaction.updateMany({
          where: { idTransaction: payment.idTransaction, status: 'PENDING' },
          data: { processedAt: now },
        });
        if (count === 0) {
          return { RspCode: '02', Message: 'Order already confirmed' };
        }

        const callback = {
          vnpResponseCode: responseCode,
          vnpTransactionNo: query['vnp_TransactionNo'] ?? null,
          vnpBankCode: query['vnp_BankCode'] ?? null,
          vnpPayDate: query['vnp_PayDate'] ?? null,
          rawCallback: query,
        };
        if (responseCode !== '00' || transactionStatus !== '00') {
          await tx.paymentTransaction.update({
            where: { idTransaction: payment.idTransaction },
            data: {
              ...callback,
              status: 'FAILED',
              errorMessage:
                responseCode === '00'
                  ? `VNPay transaction status: ${transactionStatus}`
                  : this.mapResponseCode(responseCode),
            },
          });
          return { RspCode: '00', Message: 'Order processed' };
        }

        let idCreditTransaction: string | null = null;
        let idSubscription: string | null = null;
        if (payment.packageType === 'CREDIT') {
          const credit = await this.creditsService.creditFromPayment(
            tx,
            payment,
          );
          idCreditTransaction = credit.idTransaction;
        } else {
          const subscription =
            await this.subscriptionService.activateFromPayment(tx, payment);
          idSubscription = subscription.idSubscription;
        }

        await tx.paymentTransaction.update({
          where: { idTransaction: payment.idTransaction },
          data: {
            ...callback,
            status: 'SUCCESS',
            paidAt: now,
            errorMessage: null,
            idCreditTransaction,
            idSubscription,
          },
        });
        return { RspCode: '00', Message: 'Confirm Success' };
      });
    } catch (err: unknown) {
      this.logger.error(`Provision failed for ${vnpTxnRef}`, err);
      return { RspCode: '99', Message: 'Provision failed' };
    }
  }

  private mapResponseCode(code: string | undefined): string {
    const map: Record<string, string> = {
      '00': 'Thanh cong',
      '07': 'Nghi ngo gian lan',
      '09': 'Khach hang chua dang ky InternetBanking',
      '10': 'Xac thuc thong tin sai qua 3 lan',
      '11': 'Het han thanh toan',
      '12': 'The bi khoa',
      '13': 'Sai mat khau OTP',
      '24': 'Khach hang huy',
      '51': 'Khong du so du',
      '65': 'Vuot han muc giao dich trong ngay',
      '75': 'Ngan hang dang bao tri',
      '79': 'Sai mat khau qua so lan quy dinh',
      '99': 'Loi khac',
    };
    return code && map[code] ? map[code] : `Loi (${code ?? 'unknown'})`;
  }

  /**
   * Query transaction status (for reconciliation)
   */
  async queryTransaction(txnRef: string): Promise<any> {
    // Implementation for querying VNPay transaction status
    // Uses the Query/Refund API endpoint
  }

  /**
   * Format date to yyyyMMddHHmmss in GMT+7 (VNPay requirement),
   * independent of host timezone.
   */
  private formatDate(date: Date): string {
    // Shift epoch by +7h, then read UTC components — works on any host TZ.
    const gmt7 = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    const yyyy = gmt7.getUTCFullYear();
    const MM = String(gmt7.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(gmt7.getUTCDate()).padStart(2, '0');
    const HH = String(gmt7.getUTCHours()).padStart(2, '0');
    const mm = String(gmt7.getUTCMinutes()).padStart(2, '0');
    const ss = String(gmt7.getUTCSeconds()).padStart(2, '0');
    return `${yyyy}${MM}${dd}${HH}${mm}${ss}`;
  }
}
