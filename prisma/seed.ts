
import "dotenv/config";
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Role } from "../generated/prisma/enums";
import { hashPassword } from "../lib/password";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is missing");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  const password = process.env.DEMO_PASSWORD;

  if (!password || password.length < 12) {
    throw new Error(
      "DEMO_PASSWORD must be at least 12 characters"
    );
  }

  const passwordHash = await hashPassword(password);

  const accounts = [
    {
      name: "Demo Citizen",
      email: "citizen@gajasentinel.test",
      role: Role.CITIZEN,
    },
    {
      name: "Forest Officer",
      email: "officer@gajasentinel.test",
      role: Role.OFFICER,
    },
    {
      name: "Field Responder",
      email: "responder@gajasentinel.test",
      role: Role.RESPONDER,
    },
    {
      name: "System Admin",
      email: "admin@gajasentinel.test",
      role: Role.ADMIN,
    },
  ];

  for (const account of accounts) {
    const user = await prisma.user.upsert({
      where: { email: account.email },
      update: {},
      create: {
        ...account,
        passwordHash,
      },
    });

    if (user.role !== account.role) {
      throw new Error(
        `Unexpected role for ${account.email}`
      );
    }

    if (user.role === Role.RESPONDER) {
      await prisma.responderProfile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          designation: "Field Responder",
          division: "Odisha Forest Division",
          status: "AVAILABLE",
        },
      });
    }

    console.log(`Ready: ${user.email} (${user.role})`);
  }

  console.log("Database seeding completed.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
