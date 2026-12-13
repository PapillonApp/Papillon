import { Papicons } from "@getpapillon/papicons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useTheme } from "expo-router/react-navigation";
import i18n, { t } from "i18next";
import React from "react";
import { Pressable, View } from "react-native";
import Reanimated, { LinearTransition } from "react-native-reanimated";

import { getManager } from "@/services/shared";
import Icon from "@/ui/components/Icon";
import Stack from "@/ui/components/Stack";
import Typography from "@/ui/components/Typography";
import Button from "@/ui/new/Button";
import Checkbox from "@/ui/new/Checkbox";
import { ListTouchable } from "@/ui/new/List";
import { Animation } from "@/ui/utils/Animation";
import { PapillonAppearIn, PapillonAppearOut } from "@/ui/utils/Transition";
import { warn } from "@/utils/logger/logger";
import { BagItem, CanteenQRService, CourseDay, EvaluationInsight, MagicInsight, ResultInsight, StarDish } from "@/utils/magic/insights/rules";
import { getCodeType } from "@/utils/services/helper";
import { getSubjectEmoji } from "@/utils/subjects/emoji";
import { getSubjectName } from "@/utils/subjects/name";


const QR_COLOR = "#C800AD";
const DISH_COLOR = "#F08A00";

const DISH_TAGLINES = [
  "Magic_Dish_Tagline_1",
  "Magic_Dish_Tagline_2",
  "Magic_Dish_Tagline_3",
];

interface MagicWidgetProps {
  insights: MagicInsight[];
  bagItems: BagItem[];
  checked: string[];
  qrService?: CanteenQRService;
  onDismiss: (kind: MagicInsight["kind"]) => void;
  onToggleBagItem: (id: string) => void;
  onOpenQR?: () => void;
}

const formatTime = (date: Date) =>
  date.toLocaleTimeString(i18n.language, {
    hour: "2-digit",
    minute: "2-digit",
  });

const InsightCard = ({
  color,
  tile,
  title,
  subtitle,
  onDismiss,
  children,
}: {
  color: string;
  tile: React.ReactNode;
  title: string;
  subtitle?: string;
  onDismiss: () => void;
  children?: React.ReactNode;
}) => {
  const theme = useTheme();

  return (
    <Reanimated.View
      entering={PapillonAppearIn}
      exiting={PapillonAppearOut}
      layout={Animation(LinearTransition, "list")}
    >
      <Stack
        radius={20}
        padding={[12, 12]}
        gap={12}
        backgroundColor={color + "12"}
      >
        <Stack direction="horizontal" vAlign="center" gap={12}>
          <Stack
            hAlign="center"
            vAlign="center"
            radius={14}
            backgroundColor={color + "26"}
            style={{ width: 44, height: 44 }}
          >
            {tile}
          </Stack>
          <Stack flex gap={0}>
            <Typography variant="title" color={color} numberOfLines={2}>
              {title}
            </Typography>
            {subtitle && (
              <Typography variant="body2" color="secondary" numberOfLines={1}>
                {subtitle}
              </Typography>
            )}
          </Stack>
          <ListTouchable hitSlop={10} onPress={onDismiss}>
            <Stack
              hAlign="center"
              vAlign="center"
              radius={14}
              backgroundColor={String(theme.colors.text) + "0D"}
              style={{ width: 28, height: 28 }}
            >
              <Icon size={14} papicon opacity={0.45}>
                <Papicons name="Cross" />
              </Icon>
            </Stack>
          </ListTouchable>
        </Stack>
        {children}
      </Stack>
    </Reanimated.View>
  );
};

const QRInsight = ({
  service,
  onDismiss,
  onOpen,
}: {
  service?: CanteenQRService;
  onDismiss: () => void;
  onOpen?: () => void;
}) => {
  const [loading, setLoading] = React.useState(false);

  const openQR = React.useCallback(async () => {
    if (onOpen) {
      onOpen();
      return;
    }
    if (!service) {
      return;
    }
    setLoading(true);
    try {
      const { data } = await getManager().getCanteenQRCodes(service.id);
      router.push({
        pathname: "/(features)/(cards)/qrcode",
        params: {
          qrcode: data,
          type: getCodeType(service.serviceId),
          service: service.serviceId,
        },
      });
    } catch (e) {
      warn(String(e));
      router.push("/(features)/(cards)/cards");
    } finally {
      setLoading(false);
    }
  }, [service, onOpen]);

  return (
    <InsightCard
      color={QR_COLOR}
      tile={
        <Icon papicon fill={QR_COLOR}>
          <Papicons name="QrCode" />
        </Icon>
      }
      title={t("Magic_QR_Title")}
      subtitle={t("Magic_QR_Subtitle")}
      onDismiss={onDismiss}
    >
      <Button
        label={loading ? t("Magic_QR_Loading") : t("Magic_QR_Action")}
        onPress={openQR}
        disabled={loading}
        color={QR_COLOR}
        height={44}
        fullWidth
      />
    </InsightCard>
  );
};

const DishInsight = ({
  dish,
  onDismiss,
}: {
  dish: StarDish;
  onDismiss: () => void;
}) => {
  const tagline = DISH_TAGLINES[new Date().getDate() % DISH_TAGLINES.length];

  return (
    <InsightCard
      color={DISH_COLOR}
      tile={
        <Typography style={{ fontSize: 24, lineHeight: 30 }}>
          {dish.emoji}
        </Typography>
      }
      title={t("Magic_Dish_Title", { dish: dish.name })}
      subtitle={t(tagline)}
      onDismiss={onDismiss}
    />
  );
};

const bagItemLabel = (
  item: BagItem
): { emoji: string; label: string; detail?: string } => {
  if (item.kind === "gear") {
    return { emoji: item.emoji, label: t(`Magic_Gear_${item.gear}`) };
  }
  if (item.kind === "extracted") {
    return {
      emoji: item.emoji,
      label: item.label,
      detail: getSubjectName(item.homework.subject),
    };
  }
  return {
    emoji: getSubjectEmoji(item.homework.subject),
    label: t("Magic_Bag_Homework", {
      subject: getSubjectName(item.homework.subject),
    }),
    detail: item.homework.content.replace(/<[^>]*>/g, "").trim(),
  };
};

const BagInsight = ({
  day,
  isToday,
  items,
  checked,
  onToggle,
  onDismiss,
}: {
  day: CourseDay;
  isToday: boolean;
  items: BagItem[];
  checked: string[];
  onToggle: (id: string) => void;
  onDismiss: () => void;
}) => {
  const theme = useTheme();
  const color = String(theme.colors.primary);
  const done = items.filter(item => checked.includes(item.id)).length;
  const ready = done === items.length;

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dayLabel =
    tomorrow.toDateString() === day.date.toDateString()
      ? t("Magic_Bag_Tomorrow")
      : day.date.toLocaleDateString(i18n.language, { weekday: "long" });

  const title = ready
    ? t("Magic_Bag_Ready")
    : isToday
      ? t("Magic_Bag_Title_Today")
      : t("Magic_Bag_Title", { day: dayLabel });

  const first = day.courses[0].from;
  const last = day.courses[day.courses.length - 1].to;

  const toggle = (id: string) => {
    Haptics.selectionAsync();
    onToggle(id);
  };

  return (
    <InsightCard
      color={color}
      tile={
        <Typography style={{ fontSize: 24, lineHeight: 30 }}>
          {ready ? "✨" : "🎒"}
        </Typography>
      }
      title={title}
      subtitle={t("Magic_Bag_Subtitle", {
        done,
        total: items.length,
        from: formatTime(first),
        to: formatTime(last),
      })}
      onDismiss={onDismiss}
    >
      <View style={{ gap: 2 }}>
        {items.map(item => {
          const { emoji, label, detail } = bagItemLabel(item);
          const isChecked = checked.includes(item.id);
          return (
            <Pressable key={item.id} onPress={() => toggle(item.id)}>
              <Stack
                direction="horizontal"
                vAlign="center"
                gap={12}
                padding={[4, 6]}
                style={{ opacity: isChecked ? 0.5 : 1 }}
              >
                <Typography
                  style={{
                    fontSize: 20,
                    lineHeight: 26,
                    width: 28,
                    textAlign: "center",
                  }}
                >
                  {emoji}
                </Typography>
                <Stack flex gap={0}>
                  <Typography variant="body1" color="text" numberOfLines={1}>
                    {label}
                  </Typography>
                  {detail ? (
                    <Typography
                      variant="caption"
                      color="secondary"
                      numberOfLines={1}
                    >
                      {detail}
                    </Typography>
                  ) : null}
                </Stack>
                <Checkbox
                  checked={isChecked}
                  onChange={() => toggle(item.id)}
                />
              </Stack>
            </Pressable>
          );
        })}
      </View>
    </InsightCard>
  );
};

const EVAL_COLOR = "#7B5CFF";
const GOOD_COLOR = "#29947A";
const WATCH_COLOR = "#E8862A";

const formatNumber = (value: number, signed = false) =>
  `${signed && value > 0 ? "+" : ""}${value.toLocaleString(i18n.language, { maximumFractionDigits: 1 })}`;

const typeLabel = (type: string) => t(`Magic_EvalType_${type}`, { defaultValue: t("Magic_EvalType_controle") });

const dayLabel = (date: number) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((date - today.getTime()) / 86_400_000);
  if (days === 0) {
    return t("Magic_Day_Today");
  }
  if (days === 1) {
    return t("Magic_Bag_Tomorrow");
  }
  return new Date(date).toLocaleDateString(i18n.language, { weekday: "long" });
};

const Chip = ({ color, label }: { color: string; label: string }) => (
  <Stack direction="horizontal" vAlign="center" padding={[10, 5]} radius={10} backgroundColor={color + "1A"}>
    <Typography variant="caption" color={color} numberOfLines={1}>
      {label}
    </Typography>
  </Stack>
);

const EvaluationCard = ({ insight, onDismiss }: { insight: EvaluationInsight; onDismiss: () => void }) => {
  const chips: string[] = [];
  if (insight.remaining > 0) {
    chips.push(t("Magic_Eval_Remaining", { count: insight.remaining, minutes: insight.remainingMinutes }));
  }
  if (insight.stakes) {
    chips.push(t("Magic_Eval_Stakes", { down: formatNumber(insight.stakes.down, true), up: formatNumber(insight.stakes.up, true) }));
  }

  return (
    <InsightCard
      color={EVAL_COLOR}
      tile={<Typography style={{ fontSize: 24, lineHeight: 30 }}>📝</Typography>}
      title={t("Magic_Eval_Title", { type: typeLabel(insight.type), subject: insight.subject, day: dayLabel(insight.date) })}
      subtitle={insight.topics.length > 0 ? insight.topics.join(" · ") : t("Magic_Eval_NoTopics")}
      onDismiss={onDismiss}
    >
      {chips.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {chips.map(chip => (
            <Chip key={chip} color={EVAL_COLOR} label={chip} />
          ))}
        </View>
      )}
    </InsightCard>
  );
};

const ResultCard = ({ insight, onDismiss }: { insight: ResultInsight; onDismiss: () => void }) => {
  const good = (insight.deltaOwn ?? 0) >= 0;
  const color = good ? GOOD_COLOR : WATCH_COLOR;
  const emoji = (insight.deltaOwn ?? 0) >= 1 ? "🎉" : (insight.deltaOwn ?? 0) <= -1 ? "💪" : "📊";
  const details = [
    insight.deltaOwn !== undefined ? t("Magic_Result_Delta", { delta: formatNumber(insight.deltaOwn, true) }) : undefined,
    insight.impact !== undefined ? t("Magic_Result_Impact", { impact: formatNumber(insight.impact, true) }) : undefined,
  ].filter(Boolean) as string[];

  return (
    <InsightCard
      color={color}
      tile={<Typography style={{ fontSize: 24, lineHeight: 30 }}>{emoji}</Typography>}
      title={t("Magic_Result_Title", { value: formatNumber(insight.value), type: typeLabel(insight.type), subject: insight.subject })}
      subtitle={details.join(" · ") || undefined}
      onDismiss={onDismiss}
    />
  );
};

const MagicWidget = ({
  insights,
  bagItems,
  checked,
  qrService,
  onDismiss,
  onToggleBagItem,
  onOpenQR,
}: MagicWidgetProps) => (
  <View style={{ paddingHorizontal: 10, paddingBottom: 10, gap: 8 }}>
    {insights.map(insight => {
      const dismiss = () => onDismiss(insight.kind);
      switch (insight.kind) {
        case "qr":
          return <QRInsight key="qr" service={qrService} onDismiss={dismiss} onOpen={onOpenQR} />;
        case "dish":
          return (
            <DishInsight key="dish" dish={insight.dish} onDismiss={dismiss} />
          );
        case "evaluation":
          return <EvaluationCard key="evaluation" insight={insight} onDismiss={dismiss} />;
        case "result":
          return <ResultCard key="result" insight={insight} onDismiss={dismiss} />;
        case "bag":
          return (
            <BagInsight
              key="bag"
              day={insight.day}
              isToday={insight.isToday}
              items={bagItems}
              checked={checked}
              onToggle={onToggleBagItem}
              onDismiss={dismiss}
            />
          );
      }
    })}
  </View>
);

export default React.memo(MagicWidget);
