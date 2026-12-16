import {
  Controller,
  ForbiddenException,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from 'src/auth/passport/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('create-user')
  @Roles(Role.ADMIN)
  @UseInterceptors(FileInterceptor('avatar'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        nameUser: { type: 'string', example: 'Nguyen Van A' },
        email: { type: 'string', example: 'a@gmail.com' },
        phoneNumber: { type: 'string', example: '0123456789' },
        accountType: { type: 'string', example: 'LOCAL' },
        address: { type: 'string', example: 'Hanoi' },
        password: { type: 'string', example: 'password' },
        gender: { type: 'string', example: 'Male' },
        role: { type: 'string', example: 'USER' },
        level: { type: 'string', example: 'Low' },
        avatar: { type: 'string', format: 'binary' },
      },
    },
  })
  create(
    @Body() createUserDto: CreateUserDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.usersService.create(createUserDto, file);
  }

  @Get('get-all')
  @Roles(Role.ADMIN, Role.GIAOVIEN)
  findAll(@Query() pagination: PaginationDto) {
    return this.usersService.findAll(pagination);
  }

  @Get('get-one/:idUser')
  // Public: lấy profile user (giữ JwtAuthGuard ở class level, không yêu cầu role)
  findOne(@Param('idUser') idUser: string) {
    return this.usersService.findOne(idUser);
  }

  @Patch('update-user/:idUser')
  @UseInterceptors(FileInterceptor('avatar'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        nameUser: { type: 'string', example: 'Nguyen Van A' },
        email: { type: 'string', example: 'a@gmail.com' },
        phoneNumber: { type: 'string', example: '0123456789' },
        accountType: { type: 'string', example: 'LOCAL' },
        address: { type: 'string', example: 'Hanoi' },
        gender: { type: 'string', example: 'Male' },
        role: { type: 'string', example: 'USER' },
        level: { type: 'string', example: 'Low' },
        isActive: { type: 'boolean', example: true },
        avatar: { type: 'string', format: 'binary' },
      },
    },
  })
  async update(
    @Param('idUser') idUser: string,
    @Body() updateUserDto: UpdateUserDto,
    @Req() req: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const isAdmin = req?.user?.role === Role.ADMIN;
    const isSelf = req?.user?.userId === idUser;
    if (!isAdmin && !isSelf) {
      throw new ForbiddenException('You can only update your own profile');
    }
    const sanitizedDto: UpdateUserDto = isAdmin
      ? updateUserDto
      : (({ role: _r, accountType: _a, isActive: _active, ...rest }) =>
          rest as UpdateUserDto)(updateUserDto);
    return this.usersService.update(idUser, sanitizedDto, file);
  }

  @Delete('delete-user/:idUser')
  @Roles(Role.ADMIN)
  remove(@Param('idUser') idUser: string) {
    return this.usersService.remove(idUser);
  }
}
