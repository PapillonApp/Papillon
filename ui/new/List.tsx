import { useTheme } from "expo-router/react-navigation";
import { Href, Link } from "expo-router";
import { FlashList } from "@shopify/flash-list";
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, TouchableNativeFeedback, TouchableOpacity, View } from "react-native";
import Reanimated, { LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from "react-native-safe-area-context";

import { Animation } from "../utils/Animation";
import { useDragSafePress } from "../utils/useDragSafePress";
import { PapillonAppearIn, PapillonAppearOut } from "../utils/Transition";
import Typography from "./Typography";
import { SAFE_HORIZONTAL_EDGES } from "../components/SafeHorizontalView";

type MarkerProps = {
  children?: React.ReactNode;
};

type ListItemProps = MarkerProps & {
  id?: string;
  animated?: boolean;
  onPress?: () => void;
  href?: Href;
  containerStyle?: any;
  style?: any;
  entering?: any;
  exiting?: any;
  preview?: boolean | React.ReactNode;
};

type ListViewProps = MarkerProps & {
  id?: string;
  style?: any;
};

type ListRuntimeItemContext = {
  renderItem: (props: ListItemProps) => React.ReactNode;
} | null;

const ListRuntimeItemContext = React.createContext<ListRuntimeItemContext>(null);

const isType = (child, component, name) => {
  return child?.type && (child.type === component || child.type.displayName === name);
};

const getComponentTypeName = (type: any) => {
  return type?.displayName || type?.name || type?.type?.displayName || type?.type?.name || "";
};

const shouldApplyDefaultLeadingOpacity = (node: React.ReactNode) => {
  if (!React.isValidElement(node)) {
    return false;
  }
  const typeName = getComponentTypeName(node.type);
  if (typeName === "Icon") {
    return true;
  }
  return typeof typeName === "string" && typeName.toLowerCase().includes("papicon");
};

const withDefaultLeadingOpacity = (node: React.ReactNode): React.ReactNode => {
  if (Platform.OS !== "ios" || node == null) {
    return node;
  }

  if (Array.isArray(node)) {
    return node.map((child) => withDefaultLeadingOpacity(child));
  }

  if (!React.isValidElement(node)) {
    return node;
  }

  if (node.type === React.Fragment) {
    return React.cloneElement(node, {
      children: React.Children.map(node.props.children, (child) => withDefaultLeadingOpacity(child)),
    });
  }

  if (node.props?.opacity !== undefined || !shouldApplyDefaultLeadingOpacity(node)) {
    return node;
  }

  return React.cloneElement(node, { opacity: 0.6 });
};

const splitItemChildren = (children: React.ReactNode) => {
  let leading = null;
  let trailing = null;
  const main = [];

  React.Children.forEach(children, (child) => {
    if (!child) {
      return;
    }

    const type = child.type;
    if (type === Leading || type?.displayName === "List.Leading") {
      leading = withDefaultLeadingOpacity(child.props.children);
    } else if (type === Trailing || type?.displayName === "List.Trailing") {
      trailing = child.props.children;
    } else {
      main.push(child);
    }
  });

  return { leading, trailing, main };
};

const renderListRow = ({
  itemProps,
  leading,
  trailing,
  main,
  isFirst,
  isLast,
  gapBefore = 0,
  listAnimated,
  colors,
  }) => {
  const ItemComponent = listAnimated ? Reanimated.View : View;
  const entering = itemProps.entering ?? (itemProps.animated ? PapillonAppearIn : undefined);
  const exiting = itemProps.exiting ?? (itemProps.animated ? PapillonAppearOut : undefined);
  const row = (
    <View
      style={[
        styles.row,
        isFirst && styles.first,
        isLast && styles.last,
        {
          backgroundColor: colors.item,
          overflow: "hidden",
          ...itemProps.style,
        },
        Platform.OS === "android"
          ? {
              borderTopLeftRadius: isFirst ? 20 : 8,
              borderTopRightRadius: isFirst ? 20 : 8,
              borderBottomLeftRadius: isLast ? 20 : 8,
              borderBottomRightRadius: isLast ? 20 : 8,
            }
          : null,
      ]}
    >
      {leading && <View style={styles.leading}>{leading}</View>}
      <View style={styles.body}>{main}</View>
      {trailing && <View style={styles.trailing}>{trailing}</View>}
    </View>
  );
  const separator =
    Platform.OS === "ios" && !isLast ? (
      <View style={[styles.separatorContainer, { backgroundColor: colors.item }]}>
        <View style={[styles.separator, { backgroundColor: colors.border }]} />
      </View>
    ) : null;
  const touchable = (
    <ListTouchable {...(itemProps.onPress ? { onPress: itemProps.onPress } : {})}>
      {row}
    </ListTouchable>
  );

  return (
    <ItemComponent
      style={[
        styles.rowContainer,
        isFirst && styles.first,
        isLast && styles.last,
        { marginTop: gapBefore },
        Platform.OS === "android"
          ? { marginBottom: !isLast ? 4 : 0 }
          : {
              borderColor: colors.border,
              backgroundColor: colors.border,
              borderWidth: 0,
              elevation: 1,
              overflow: "visible",
              ...itemProps.containerStyle,
            },
      ]}
      layout={
        itemProps.animated ? Animation(LinearTransition, "list") : undefined
      }
      entering={entering}
      exiting={exiting}
    >
      {itemProps.href ? (
        <Link href={itemProps.href} asChild>
          {itemProps.preview !== undefined && (
            <Link.Preview>
              {itemProps.preview === true ? undefined : itemProps.preview}
            </Link.Preview>
          )}
          {itemProps.preview !== undefined ? (
              <Link.Trigger>{touchable}</Link.Trigger>
          ) : (
            touchable
          )}
        </Link>
      ) : (
        touchable
      )}
      {separator}
    </ItemComponent>
  );
};

const Item: React.FC<ListItemProps> = (props) => {
  const runtimeContext = useContext(ListRuntimeItemContext);
  if (runtimeContext) {
    return runtimeContext.renderItem(props);
  }
  return props.children;
};
Item.displayName = "List.Item";

const Leading: React.FC<MarkerProps> = ({ children }) => children;
Leading.displayName = "List.Leading";

const Trailing: React.FC<MarkerProps> = ({ children }) => children;
Trailing.displayName = "List.Trailing";

const Section: React.FC<MarkerProps & { id?: string }> = ({ children }) => children;
Section.displayName = "List.Section";

const SectionTitle: React.FC<MarkerProps & { id?: string }> = ({ children }) => children;
SectionTitle.displayName = "List.SectionTitle";

const Label: React.FC<MarkerProps> = ({ children }) => children;
Label.displayName = "List.Label";

const ViewItem: React.FC<ListViewProps> = ({ children }) => children;
ViewItem.displayName = "List.View";

const RawRuntimeItem: React.FC<{
  index: number;
  total: number;
  itemProps: ListItemProps;
  animated: boolean;
  colors: any;
}> = ({ index, total, itemProps, animated, colors }) => {
  const parsed = splitItemChildren(itemProps.children);
  return renderListRow({
    itemProps,
    leading: parsed.leading,
    trailing: parsed.trailing,
    main: parsed.main,
    isFirst: index === 0,
    isLast: total > 0 ? index === total - 1 : false,
    listAnimated: animated,
    colors,
  });
};

const RawRuntimeRenderer: React.FC<{
  item: any;
  animated: boolean;
  colors: any;
}> = ({ item, animated, colors }) => {
  const indexCursorRef = useRef(0);
  const countRef = useRef(0);
  const [count, setCount] = useState(0);

  indexCursorRef.current = 0;

  const runtimeValue = useMemo(() => ({
    renderItem: (itemProps: ListItemProps) => {
      const index = indexCursorRef.current;
      indexCursorRef.current += 1;
      return (
        <RawRuntimeItem
          key={itemProps.id ?? `raw-item-${index}`}
          index={index}
          total={count}
          itemProps={itemProps}
          animated={animated}
          colors={colors}
        />
      );
    },
  }), [animated, colors, count]);

  useEffect(() => {
    if (countRef.current !== indexCursorRef.current) {
      countRef.current = indexCursorRef.current;
      if (count !== countRef.current) {
        setCount(countRef.current);
      }
    }
  });

  return (
    <View style={{ marginTop: item.gapBefore }}>
      <ListRuntimeItemContext.Provider value={runtimeValue}>
        {item.rawItem}
      </ListRuntimeItemContext.Provider>
    </View>
  );
};

const MemoizedRawRuntimeRenderer = React.memo(RawRuntimeRenderer);

const List = ({
  children,
  animated = false,
  gap = 12,
  numColumns = 1,
  // When set, cells get this horizontal padding plus the left/right safe area,
  // applied natively so it follows window resizes without a JS re-render.
  safeHorizontalPadding,
  ...rest
}) => {
  const theme = useTheme();
  const { colors } = theme;

  const data = useMemo(() => {
    const parseItem = (item, index) => {
      const { leading, trailing, main } = splitItemChildren(
        item.props.children
      );

      return {
        kind: "item",
        id: item.props.id || `item-${index}`,
        leading,
        trailing,
        main,
        itemProps: item.props,
      };
    };

    const parseRawItem = (rawItem, index) => {
      return {
        kind: "raw",
        id: rawItem?.props?.id || rawItem?.key?.toString?.() || `raw-${index}`,
        rawItem,
      };
    };

    const parseSectionTitle = (sectionTitle, index, sectionId = null) => {
      let label = null;
      const main = [];

      React.Children.forEach(sectionTitle.props.children, child => {
        if (!child) {
          return;
        }

        const type = child.type;
        if (type === Label || type?.displayName === "List.Label") {
          label = child.props.children;
        } else {
          main.push(child);
        }
      });

      return {
        kind: "sectionTitle",
        id: sectionTitle.props.id || `section-title-${index}`,
        sectionId,
        label,
        main,
      };
    };

    const parseViewItem = (viewItem, index, sectionId = null) => {
      return {
        kind: "view",
        id: viewItem.props.id || `view-${index}`,
        sectionId,
        viewProps: viewItem.props,
        main: viewItem.props.children,
      };
    };

    const withSectionFlags = (items, sectionId) => {
      return items.map((item, index) => ({
        ...item,
        sectionId,
        isFirstInSection: index === 0,
        isLastInSection: index === items.length - 1,
      }));
    };

    const output = [];
    const topLevel = React.Children.toArray(children).filter(Boolean);
    let implicitItems = [];
    let implicitSectionId = null;

    const flushImplicit = () => {
      if (!implicitItems.length || !implicitSectionId) {
        implicitItems = [];
        implicitSectionId = null;
        return;
      }
      output.push(...withSectionFlags(implicitItems, implicitSectionId));
      implicitItems = [];
      implicitSectionId = null;
    };

    topLevel.forEach((child, index) => {
      if (isType(child, SectionTitle, "List.SectionTitle")) {
        flushImplicit();
        output.push(parseSectionTitle(child, index));
        return;
      }

      if (isType(child, Section, "List.Section")) {
        flushImplicit();
        const sectionId = child.props?.id || `section-${index}`;
        const sectionChildren = React.Children.toArray(
          child.props.children
        ).filter(Boolean);
        const sectionEntries = [];
        let sectionItemCursor = 0;

        sectionChildren.forEach((sectionChild, sectionChildIndex) => {
          if (isType(sectionChild, SectionTitle, "List.SectionTitle")) {
            sectionEntries.push(
              parseSectionTitle(
                sectionChild,
                `${index}-title-${sectionChildIndex}`,
                sectionId
              )
            );
            return;
          }

          if (isType(sectionChild, ViewItem, "List.View")) {
            sectionEntries.push(
              parseViewItem(
                sectionChild,
                `${index}-view-${sectionChildIndex}`,
                sectionId
              )
            );
            return;
          }

          if (isType(sectionChild, Item, "List.Item")) {
            sectionEntries.push(
              parseItem(sectionChild, `${index}-${sectionItemCursor}`)
            );
            sectionItemCursor += 1;
            return;
          }

          sectionEntries.push(
            parseRawItem(sectionChild, `${index}-raw-${sectionChildIndex}`)
          );
        });

        const sectionItems = sectionEntries.filter(
          entry => entry.kind === "item" || entry.kind === "raw"
        );
        const sectionItemsWithFlags = withSectionFlags(sectionItems, sectionId);
        let sectionItemIndex = 0;
        const normalizedSectionEntries = sectionEntries.map(entry => {
          if (entry.kind !== "item" && entry.kind !== "raw") {
            return entry;
          }
          const normalized = sectionItemsWithFlags[sectionItemIndex];
          sectionItemIndex += 1;
          return normalized;
        });

        const entries = normalizedSectionEntries.map((entry, entryIndex) => {
          if (entry.kind === "sectionTitle") {
            return {
              ...entry,
              gapBefore: entryIndex === 0 ? 0 : gap,
            };
          }

          if (entry.kind === "view") {
            return { ...entry, gapBefore: 0 };
          }

          const previous = normalizedSectionEntries[entryIndex - 1];
          if (
            entry.isFirstInSection &&
            previous?.kind === "sectionTitle"
          ) {
            return { ...entry, gapBefore: 6 };
          }

          return { ...entry, gapBefore: 0 };
        });

        output.push({
          kind: "section",
          id: sectionId,
          entries,
        });
        return;
      }

      if (isType(child, ViewItem, "List.View")) {
        flushImplicit();
        output.push(parseViewItem(child, `${index}`));
        return;
      }

      if (isType(child, Item, "List.Item")) {
        if (!implicitSectionId) {
          implicitSectionId = `section-implicit-${index}`;
        }
        implicitItems.push(
          parseItem(child, `${index}-${implicitItems.length}`)
        );
        return;
      }

      flushImplicit();
      output.push({
        ...parseRawItem(child, `${index}`),
        sectionId: `section-raw-${index}`,
        isFirstInSection: true,
        isLastInSection: true,
      });
    });

    flushImplicit();

    return output.map((entry, index) => {
      // In a multi-column layout, every item in the first visual row starts at
      // the top. Applying the inter-section gap to the second item would
      // stagger the columns before masonry positioning even begins.
      if (index < numColumns) {
        return { ...entry, gapBefore: 0 };
      }

      const previous = output[index - 1];
      if (entry.kind === "sectionTitle") {
        return { ...entry, gapBefore: gap };
      }

      if (entry.kind === "view") {
        return { ...entry, gapBefore: 0 };
      }

      if (entry.kind === "section") {
        return { ...entry, gapBefore: gap };
      }

      if (entry.isFirstInSection && previous.kind === "sectionTitle") {
        if (previous.sectionId === entry.sectionId) {
          return { ...entry, gapBefore: 6 };
        }
        return { ...entry, gapBefore: 0 };
      }

      if (entry.isFirstInSection && previous.sectionId !== entry.sectionId) {
        return { ...entry, gapBefore: gap };
      }

      return { ...entry, gapBefore: 0 };
    });
  }, [children, gap, numColumns]);

  const ListComponent = FlashList;

  const keyExtractor = useCallback(item => item.id, []);

  const renderItem = useCallback(
    ({ item }) => {
      const renderEntry = entry => {
        if (entry.kind === "sectionTitle") {
          return (
            <View
              style={[
                styles.sectionTitleContainer,
                { marginTop: entry.gapBefore },
              ]}
            >
              {entry.main}
              {entry.label && (
                <Typography
                  variant="body1"
                  weight="semibold"
                  color="textSecondary"
                >
                  {entry.label}
                </Typography>
              )}
            </View>
          );
        }

        if (entry.kind === "view") {
          return <View style={entry.viewProps.style}>{entry.main}</View>;
        }

        if (entry.kind === "raw") {
          return (
            <MemoizedRawRuntimeRenderer
              item={entry}
              animated={animated}
              colors={colors}
            />
          );
        }

        return renderListRow({
          itemProps: entry.itemProps,
          leading: entry.leading,
          trailing: entry.trailing,
          main: entry.main,
          isFirst: entry.isFirstInSection,
          isLast: entry.isLastInSection,
          gapBefore: entry.gapBefore,
          listAnimated: animated,
          colors,
        });
      };

      if (item.kind === "section") {
        return (
          <View style={{ marginTop: item.gapBefore }}>
            {item.entries.map(entry => (
              <React.Fragment key={entry.id}>
                {renderEntry(entry)}
              </React.Fragment>
            ))}
          </View>
        );
      }

      return renderEntry(item);
    },
    [animated, colors]
  );

  const contentContainerStyle = useMemo(
    () => [rest.contentContainerStyle, styles.listContentContainer],
    [rest.contentContainerStyle]
  );
  const listStyle = useMemo(
    () => StyleSheet.flatten([rest.style, styles.list]),
    [rest.style]
  );
  const removeClippedSubviews =
    rest.removeClippedSubviews ?? Platform.OS === "android";
  const initialNumToRender = rest.initialNumToRender ?? 10;
  const maxToRenderPerBatch = rest.maxToRenderPerBatch ?? 10;
  const updateCellsBatchingPeriod = rest.updateCellsBatchingPeriod ?? 16;
  const windowSize = rest.windowSize ?? 10;
  const estimatedItemSize = rest.estimatedItemSize ?? 74;
  const nonAnimatedListPerfProps = animated ? null : { estimatedItemSize };

  return (
    <ListComponent
      showsVerticalScrollIndicator={
        Platform.OS === "ios"
          ? (rest.showsVerticalScrollIndicator ?? true)
          : false
      }
      itemLayoutAnimation={
        animated ? Animation(LinearTransition, "list") : undefined
      }
      data={data}
      keyExtractor={keyExtractor}
      renderItem={item => {
        const isFirstColumn = item.index % numColumns === 0;
        const isLastColumn = item.index % numColumns === numColumns - 1;
        const innerPadding = numColumns > 1 ? gap / 2 : 0;

        if (safeHorizontalPadding !== undefined) {
          return (
            <SafeAreaView
              edges={{
                left: isFirstColumn ? SAFE_HORIZONTAL_EDGES.left : "off",
                right: isLastColumn ? SAFE_HORIZONTAL_EDGES.right : "off",
              }}
              style={{
                paddingLeft: isFirstColumn ? safeHorizontalPadding : innerPadding,
                paddingRight: isLastColumn ? safeHorizontalPadding : innerPadding,
              }}
            >
              {renderItem(item)}
            </SafeAreaView>
          );
        }

        return (
          <View
            style={{
              paddingLeft: isFirstColumn ? 0 : innerPadding,
              paddingRight: isLastColumn ? 0 : innerPadding,
            }}
          >
            {renderItem(item)}
          </View>
        );
      }}
      {...rest}
      removeClippedSubviews={removeClippedSubviews}
      initialNumToRender={initialNumToRender}
      maxToRenderPerBatch={maxToRenderPerBatch}
      updateCellsBatchingPeriod={updateCellsBatchingPeriod}
      windowSize={windowSize}
      {...nonAnimatedListPerfProps}
      contentContainerStyle={contentContainerStyle}
      numColumns={numColumns}
      masonry={numColumns > 1}
      style={listStyle}
    />
  );
};

export const ListTouchable = React.memo(({ ...props }) => {
  const parentBlockPress = useContext(ListTouchableContext);
  const blockOwnPressRef = useRef(false);
  const theme = useTheme();
  const hasOnPress = typeof props.onPress === "function";

  const blockOwnPress = useCallback(() => {
    blockOwnPressRef.current = true;
  }, []);

  const handlePress = useCallback((event) => {
    parentBlockPress?.();
    if (blockOwnPressRef.current) {
      blockOwnPressRef.current = false;
      return;
    }
    props.onPress?.(event);
  }, [props.onPress, parentBlockPress]);

  // A press that drifted was a scroll or a page swipe; it must not fire.
  const dragSafe = useDragSafePress(handlePress, props.onPressIn);

  if (!hasOnPress) {
    return (
      <ListTouchableContext.Provider value={parentBlockPress}>
        <View {...props}>{props.children}</View>
      </ListTouchableContext.Provider>
    );
  }

  if (Platform.OS === "android") {
    return (
      <ListTouchableContext.Provider value={blockOwnPress}>
        <TouchableNativeFeedback
          background={TouchableNativeFeedback.Ripple(theme.colors.text + "22", true)}
          useForeground
          {...props}
          onPressIn={dragSafe.onPressIn}
          onPress={dragSafe.onPress}
        >
          {props.children}
        </TouchableNativeFeedback>
      </ListTouchableContext.Provider>
    );
  }

  return (
    <ListTouchableContext.Provider value={blockOwnPress}>
      <TouchableOpacity
        activeOpacity={0.5}
        {...props}
        onPressIn={dragSafe.onPressIn}
        onPress={dragSafe.onPress}
      >
        {props.children}
      </TouchableOpacity>
    </ListTouchableContext.Provider>
  );
});

const ListTouchableContext = React.createContext(null);

List.Item = Item;
List.Leading = Leading;
List.Trailing = Trailing;
List.Section = Section;
List.SectionTitle = SectionTitle;
List.Label = Label;
List.View = ViewItem;

const styles = StyleSheet.create({
  rowContainer: {},
  row: { flexDirection: "row", alignItems: "center", paddingVertical: Platform.OS === "android" ? 14 : 12, paddingHorizontal: 16 },
  leading: { marginRight: 16 },
  body: { flex: 1 },
  trailing: { marginLeft: 16 },
  separatorContainer: {},
  separator: { height: 0.5, marginHorizontal: 16 },
  sectionTitleContainer: { paddingHorizontal: Platform.OS === "android" ? 16 : 4, paddingVertical: 6, paddingBottom: Platform.OS === "android" ? 6 : 4, flexDirection: "row", alignItems: "center", gap: Platform.OS === "android" ? 10 : 8, marginRight: 6 },
  first: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  last: {
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  listContentContainer: {
    gap: 0,
    overflow: "visible",
  },
  list: {
    overflow: "visible",
  },
});

export default List;
