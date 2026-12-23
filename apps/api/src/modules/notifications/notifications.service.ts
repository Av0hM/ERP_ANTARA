import { CoreAuthorizationService } from "../../common/authorization/core-authorization.service";
import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import { NotificationType } from "@prisma/client";
import { ConfigService } from "@nestjs/config";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";

import { PrismaService } from "../../common/prisma/prisma.service";
import { UpdateNotificationDto } from "./dto/update-notification.dto";

interface NotificationEmailJob {
  notificationId: string;
  userId: string;
  email: string;
  title: string;
  body: string;
}

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @InjectQueue("notification-email") private readonly emailQueue: Queue,
    private readonly core: CoreAuthorizationService,
  ) {}

  async onModuleInit() {
    // Queue event listeners can be added here if needed
  }

  async list(actorId: string) {
    await this.core.actor(actorId);
    const notifications = await this.prisma.notification.findMany({
      where: { userId: actorId },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    // Legacy/general rows do not consistently retain object references; never replay stale protected content.
    return notifications.map((item) => ({
      ...item,
      ...safeNotificationContent(item),
      taskId: null,
    }));
  }

  async history(actorId: string, cursor?: string) {
    await this.core.actor(actorId);
    if (
      cursor &&
      !(await this.prisma.notification.findFirst({
        where: { id: cursor, userId: actorId },
        select: { id: true },
      }))
    )
      throw new NotFoundException("Notification not found");
    const rows = await this.prisma.notification.findMany({
      where: { userId: actorId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 21,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const items = rows.slice(0, 20).map((item) => ({
      ...item,
      ...safeNotificationContent(item),
      taskId: null,
    }));
    return {
      items,
      nextCursor: rows.length > 20 ? items[items.length - 1]?.id : undefined,
    };
  }

  async markAllRead(actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${actorId} FOR UPDATE`;
      await this.core.actor(actorId, tx);
      return tx.notification.updateMany({
        where: { userId: actorId, isRead: false },
        data: { isRead: true },
      });
    });
  }

  async createAndNotify(
    userId: string,
    title: string,
    body: string,
    type: NotificationType,
    taskId?: string,
  ) {
    await this.core.actor(userId);
    // Task linkage is optional and historical/general notifications lack reliable scope. Generic delivery is safe even if membership
    // is revoked between creation, queue delivery, and the user's later HTTP read.
    title = genericNotification.title;
    body = genericNotification.body;
    const notification = await this.prisma.notification.create({
      data: {
        userId,
        title,
        body,
        type,
      },
    });

    await this.queueEmailNotification(notification.id, userId, title, body);

    return notification;
  }

  private async queueEmailNotification(
    notificationId: string,
    userId: string,
    title: string,
    body: string,
    delayMs = 0,
  ) {
    const emailEnabled =
      this.configService.get<string>("NOTIFICATIONS_EMAIL_ENABLED") === "true";
    if (!emailEnabled) {
      return;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    if (!user?.email) {
      return;
    }

    await this.emailQueue.add(
      "send-email",
      {
        notificationId,
        userId,
        email: user.email,
        title,
        body,
      } as NotificationEmailJob,
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
        delay: delayMs,
      },
    );
  }

  async queueEmailForNotification(
    notificationId: string,
    userId: string,
  ) {
    try {
      await this.queueEmailNotification(
        notificationId,
        userId,
        genericNotification.title,
        genericNotification.body,
        5000,
      );
    } catch {
      this.logger.error("Notification email could not be queued");
    }
  }

  async update(id: string, payload: UpdateNotificationDto, actorId: string) {
    return this.core.withActor(actorId, async (tx) => {
      const result = await tx.notification.updateMany({
        where: { id, userId: actorId },
        data: { isRead: payload.isRead },
      });
      if (!result.count) throw new NotFoundException("Notification not found");
      const item = await tx.notification.findUniqueOrThrow({ where: { id } });
      return {
        ...item,
        ...safeNotificationContent(item),
        taskId: null,
      };
    });
  }

  async delete(id: string, actorId: string) {
    return this.core.withActor(actorId, async (tx) => {
      const result = await tx.notification.deleteMany({
        where: { id, userId: actorId },
      });
      if (!result.count) throw new NotFoundException("Notification not found");
      return { deleted: true };
    });
  }
}

export const genericNotification = {
  title: "ANTARA update",
  body: "An update is available. Open ANTARA to view information you can access.",
};

// Only fixed generic completion vocabulary is exposed; persisted body is never trusted.
export function safeNotificationContent(item: {
  type: NotificationType;
  title: string;
}) {
  if (item.type === "SYSTEM" && item.title === "AI analysis completed")
    return {
      title: "AI analysis completed",
      body: "Your requested insight is ready. Open AI Summarization to review it.",
    };
  if (item.type === "SYSTEM" && item.title === "AI analysis unavailable")
    return {
      title: "AI analysis unavailable",
      body: "Your requested analysis could not be completed.",
    };
  return genericNotification;
}
