import { Injectable, OnModuleInit, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Telegraf, Markup } from 'telegraf';
import { Product } from './product.interface';

interface UserState {
  step: 'name' | 'price' | 'description' | 'image';
  data: {
    name?: string;
    price?: number;
    description?: string;
  };
}

@Injectable()
export class BotService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BotService.name);
  private bot!: Telegraf;
  private products: Product[] = [
    {
      id: 1,
      name: 'shokolad',
      price: 45000,
      description: 'Tabiiy va mazali shokolat',
      image: 'https://images.unsplash.com/photo-1599599810769-bcde5a160d32?w=400',
    },
    {
      id: 2,
      name: 'pitsa',
      price: 55000,
      description: 'Premium sifatdagi pitsa',
      image: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?w=400',
    },
  ];

  private userStates: Record<number, UserState> = {};

  constructor(private configService: ConfigService) {}

  onModuleInit() {
    const token = this.configService.get<string>('BOT_TOKEN');

    if (!token) {
      this.logger.error('BOT_TOKEN topilmadi! .env faylni tekshiring');
      return;
    }

    this.logger.log('Bot ishga tushmoqda...');
    this.bot = new Telegraf(token);

    this.setupHandlers();

    this.bot.launch({ dropPendingUpdates: true })
      .then(() => this.logger.log('Bot ishga tushdi'))
      .catch(err => this.logger.error(String(err)));

    process.once('SIGINT', () => this.bot.stop('SIGINT'));
    process.once('SIGTERM', () => this.bot.stop('SIGTERM'));
  }

  setupHandlers() {
    // /start
    this.bot.start(async (ctx) => {
      await ctx.reply(
        'Xush kelibsiz.\nBuyruqlardan birini tanlang:',
        Markup.keyboard([
          ['Start'],
          ['Products'],
          ['Create'],
        ]).resize()
      );
    });

    // Start
    this.bot.hears('Start', async (ctx) => {
      await ctx.reply('Bot ishga tushdi');
    });

    // Products
    this.bot.hears('Products', async (ctx) => {
      if (this.products.length === 0) {
        await ctx.reply('Mahsulotlar yo‘q');
        return;
      }

      for (const p of this.products) {
        await ctx.replyWithPhoto(p.image, {
          caption:
            `Nomi: ${p.name}\n` +
            `Narxi: ${p.price} so'm\n` +
            `Izoh: ${p.description}`,
        });
      }
    });

    // Create
    this.bot.hears('Create', async (ctx) => {
      this.userStates[ctx.chat.id] = { step: 'name', data: {} };
      await ctx.reply('Mahsulot nomini yuboring');
    });

    // TEXT handler
    this.bot.on('text', async (ctx) => {
      const chatId = ctx.chat.id;
      const text = ctx.message.text;
      const state = this.userStates[chatId];

      if (!state) return;

      if (state.step === 'name') {
        state.data.name = text;
        state.step = 'price';
        await ctx.reply('Narxini yuboring (faqat raqam)');
      } 
      else if (state.step === 'price') {
        const price = Number(text);
        if (isNaN(price) || price <= 0) {
          await ctx.reply('Noto‘g‘ri narx yubordingiz, qaytadan kiriting');
          return;
        }
        state.data.price = price;
        state.step = 'description';
        await ctx.reply('Izoh yuboring');
      } 
      else if (state.step === 'description') {
        state.data.description = text;
        state.step = 'image';
        await ctx.reply('Rasm yuboring');
      }
    });

    // PHOTO handler
    this.bot.on('photo', async (ctx) => {
      const chatId = ctx.chat.id;
      const state = this.userStates[chatId];

      if (!state || state.step !== 'image') return;

      const photos = ctx.message.photo;

      if (!photos || photos.length === 0) {
        await ctx.reply('Rasm topilmadi, qaytadan yuboring');
        return;
      }

      const photo = photos[photos.length - 1];

      const newProduct: Product = {
        id: this.products.length + 1,
        name: state.data.name!,
        price: state.data.price!,
        description: state.data.description!,
        image: photo.file_id,
      };

      this.products.push(newProduct);
      delete this.userStates[chatId];

      await ctx.reply('Mahsulot yaratildi');
    });

    // Error handler
    this.bot.catch((err) => {
      this.logger.error(String(err));
    });
  }

  onModuleDestroy() {
    this.bot.stop();
  }
}
