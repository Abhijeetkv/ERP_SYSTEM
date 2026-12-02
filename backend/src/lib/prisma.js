const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient({
  transactionOptions: {
    maxWait: 15000,
    timeout: 30000,
  },
});

module.exports = prisma;
