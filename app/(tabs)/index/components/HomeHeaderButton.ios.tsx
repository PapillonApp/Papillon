import { Papicons } from '@getpapillon/papicons';
import { useTheme } from "expo-router/react-navigation";
import { LiquidGlassView } from '@sbaiahmed1/react-native-blur';
import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import Typography from '@/ui/components/Typography';
import { Link } from 'expo-router';

export interface HomeHeaderButtonItem {
  title: string;
  icon: string;
  color: string;
  description: string;
  route?: string;
  params?: Record<string, string>;
}

interface HomeHeaderButtonProps {
  item: HomeHeaderButtonItem;
}

const HomeHeaderButton: React.FC<HomeHeaderButtonProps> = ({ item }) => {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <LiquidGlassView
      glassOpacity={0.4}
      glassTintColor={theme.dark ? "#000000" : undefined}
      glassType='regular'
      isInteractive={true}
      style={{
        flex: 1,
        borderRadius: 22
      }}
    >

    <Link
      asChild
      href={{
        pathname: item.route ?? "/(features)/soon",
        params: item.params,
      }}
    >
      <Link.AppleZoom>
        <Pressable
          style={styles.headerBtn}
        >
          {item.image ? (
            <Image
              source={item.image}
              style={{
                width: 32,
                height: 32
              }}
            />
          ) : (
            <View
              style={{
                backgroundColor: item.color + 30,
                borderRadius: 50,
                aspectRatio: 1,
                width: 42,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Papicons name={item.icon} color={item.color} size={25} />
            </View>
          )}
          <View style={{
            flex: 1,
            overflow: 'hidden'
          }}>
            <Typography nowrap variant="h6" color={colors.text} style={{ lineHeight: 0 }}>{item.title}</Typography>
            <Typography nowrap variant="title" color={colors.text + "b3"} style={{ lineHeight: 0 }}>{item.description}</Typography>
          </View>
        </Pressable>
      </Link.AppleZoom>
    </Link>
    </LiquidGlassView >
  );
};

const styles = StyleSheet.create({
  headerBtn: {
    flex: 1,
    width: "100%",
    flexDirection: "row",
    borderCurve: "circular",
    borderRadius: 20,
    padding: 10,
    gap: 8,
    alignItems: "center",
  }
});

export default HomeHeaderButton;
