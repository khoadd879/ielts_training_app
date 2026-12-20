// Create E2E test user via project's bcrypt helper
const { PrismaClient } = require('@prisma/client');
const { randomUUID } = require('crypto');
const bcrypt = require('bcrypt');

(async () => {
  const p = new PrismaClient();
  try {
    const email = 'e2e@test.local';
    let user = await p.user.findFirst({ where: { email } });
    if (user) {
      console.log('Reusing existing user:', user.idUser);
    } else {
      const hash = await bcrypt.hash('e2epass123', 10);
      user = await p.user.create({
        data: {
          idUser: randomUUID(),
          email,
          password: hash,
          nameUser: 'E2E User',
          isActive: true,
          accountType: 'LOCAL',
          role: 'USER',
        },
      });
      console.log('Created user:', user.idUser);
    }
    console.log('email=' + email);
    console.log('password=e2epass123');
  } finally {
    await p.$disconnect();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
