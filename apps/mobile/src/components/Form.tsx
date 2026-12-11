import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { c, radius, size, space, type } from '../theme';
import { OptionsSheet } from './OptionsSheet';
import { appui } from '../motion';

/** Libellé toujours visible au-dessus du champ (le texte d'exemple disparaît à la saisie). */
function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <Text
      style={styles.label}
      accessible={false}
      importantForAccessibility="no"
      maxFontSizeMultiplier={1.4}
    >
      {label}
      {required ? <Text style={styles.labelReq}> *</Text> : null}
    </Text>
  );
}

/** Nom lu par les lecteurs d'écran, avec la mention « obligatoire ». */
function nomAccessible(label: string, required?: boolean) {
  return required ? `${label}, obligatoire` : label;
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  secureTextEntry,
  required,
  autoCapitalize,
  autoCorrect,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'email-address' | 'phone-pad';
  secureTextEntry?: boolean;
  required?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <FieldLabel label={label} required={required} />
      <TextInput
        style={[styles.input, focused && styles.inputFocused]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.inkSubtle}
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={nomAccessible(label, required)}
      />
    </View>
  );
}

/** Champ montant affiché `USD 1000` / `CDF 1000` hors édition. */
export function MoneyField({
  label,
  value,
  currency,
  onChange,
  required,
  allowEmpty,
}: {
  label: string;
  value: number | undefined;
  currency: string;
  onChange: (v: number | undefined) => void;
  required?: boolean;
  allowEmpty?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const shown =
    focused
      ? draft
      : value != null && value > 0
        ? `${currency} ${value}`
        : '';

  return (
    <View style={styles.field}>
      <FieldLabel label={label} required={required} />
      <TextInput
        style={[styles.input, focused && styles.inputFocused]}
        value={shown}
        keyboardType="numeric"
        accessibilityLabel={nomAccessible(label, required)}
        onFocus={() => {
          setFocused(true);
          setDraft(value != null && value > 0 ? String(value) : '');
        }}
        onBlur={() => {
          setFocused(false);
          const cleaned = draft.replace(/[^\d.]/g, '');
          if (!cleaned) {
            onChange(allowEmpty ? undefined : 0);
            setDraft('');
            return;
          }
          const n = Number(cleaned);
          onChange(Number.isFinite(n) ? n : allowEmpty ? undefined : 0);
        }}
        onChangeText={(t) => {
          const cleaned = t.replace(/[^\d.]/g, '');
          setDraft(cleaned);
          if (!cleaned) {
            onChange(allowEmpty ? undefined : 0);
            return;
          }
          const n = Number(cleaned);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </View>
  );
}

/** Champ durée affiché `12 mois` / `2 ans` / `3 semaines` hors édition. */
export function DurationField({
  label,
  value,
  unit,
  onChange,
  required,
  allowEmpty,
}: {
  label: string;
  value: number | undefined;
  unit: 'mois' | 'annees' | 'semaines';
  onChange: (v: number | undefined) => void;
  required?: boolean;
  allowEmpty?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const unitLabel = (n: number) => {
    if (unit === 'mois') return 'mois';
    if (unit === 'annees') return n === 1 ? 'an' : 'ans';
    return n === 1 ? 'semaine' : 'semaines';
  };

  const shown =
    focused
      ? draft
      : value != null && value > 0
        ? `${value} ${unitLabel(value)}`
        : '';

  return (
    <View style={styles.field}>
      <FieldLabel label={label} required={required} />
      <TextInput
        style={[styles.input, focused && styles.inputFocused]}
        value={shown}
        keyboardType="numeric"
        accessibilityLabel={nomAccessible(label, required)}
        onFocus={() => {
          setFocused(true);
          setDraft(value != null && value > 0 ? String(value) : '');
        }}
        onBlur={() => {
          setFocused(false);
          const cleaned = draft.replace(/[^\d]/g, '');
          if (!cleaned) {
            onChange(allowEmpty ? undefined : 0);
            setDraft('');
            return;
          }
          const n = Number(cleaned);
          onChange(Number.isFinite(n) ? n : allowEmpty ? undefined : 0);
        }}
        onChangeText={(t) => {
          const cleaned = t.replace(/[^\d]/g, '');
          setDraft(cleaned);
          if (!cleaned) {
            onChange(allowEmpty ? undefined : 0);
            return;
          }
          const n = Number(cleaned);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </View>
  );
}

/** Flat switch capsule for exactly 2 options (e.g. Sexe). */
function FlatSwitch({
  value,
  options,
  onChange,
  accessibilityLabel,
}: {
  value: string;
  options: readonly [string, string] | readonly string[];
  onChange: (v: string) => void;
  accessibilityLabel?: string;
}) {
  const [a, b] = options;
  return (
    <View style={styles.flatSwitch} accessibilityLabel={accessibilityLabel}>
      <Pressable accessibilityRole="button"
        style={({ pressed }) => [[styles.flatHalf, value === a && styles.flatHalfOn], pressed && appui.bouton]}
        onPress={() => onChange(a)}
      >
        <Text
          style={[styles.flatText, value === a && styles.flatTextOn]}
          numberOfLines={1}
        >
          {a}
        </Text>
      </Pressable>
      <View style={styles.flatDivider} />
      <Pressable accessibilityRole="button"
        style={({ pressed }) => [[styles.flatHalf, value === b && styles.flatHalfOn], pressed && appui.bouton]}
        onPress={() => onChange(b)}
      >
        <Text
          style={[styles.flatText, value === b && styles.flatTextOn]}
          numberOfLines={1}
        >
          {b}
        </Text>
      </Pressable>
    </View>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  required,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  required?: boolean;
}) {
  if (options.length === 2) {
    return (
      <View style={styles.field}>
        <FieldLabel label={label} required={required} />
        <FlatSwitch
          value={value}
          options={options}
          onChange={onChange}
          accessibilityLabel={label}
        />
      </View>
    );
  }

  return (
    <View style={styles.field}>
      <FieldLabel label={label} required={required} />
      <View style={styles.chips}>
        {options.map((o) => (
          <Pressable accessibilityRole="button"
            key={o}
            onPress={() => onChange(o)}
            style={({ pressed }) => [styles.chip, value === o && styles.chipOn, pressed && appui.bouton]}
            accessibilityLabel={`${label}: ${o}`}
          >
            <Text style={[styles.chipText, value === o && styles.chipTextOn]}>
              {o}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Liste → bottom sheet (communes, listes fermées, etc.). */
export function ListSelectField({
  label,
  value,
  options,
  onChange,
  required,
  placeholder,
  subtitle,
  searchable = true,
  searchPlaceholder,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  required?: boolean;
  placeholder?: string;
  subtitle?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const ph = placeholder ?? 'Choisir';

  return (
    <View style={styles.field}>
      <FieldLabel label={label} required={required} />
      <Pressable
        style={({ pressed }) => [[styles.listTrigger, open && styles.inputFocused], pressed && appui.ligne]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${nomAccessible(label, required)} : ${value || 'non renseigné'}`}
      >
        <Text
          style={value ? styles.listTriggerValue : styles.listTriggerPlaceholder}
          numberOfLines={1}
        >
          {value || ph}
        </Text>
        <Ionicons name="chevron-down" size={18} color={c.inkMuted} />
      </Pressable>

      <OptionsSheet
        visible={open}
        title={label}
        subtitle={subtitle ?? 'Choisissez une option'}
        options={options}
        value={value}
        searchable={searchable}
        searchPlaceholder={searchPlaceholder ?? 'Rechercher…'}
        onClose={() => setOpen(false)}
        onConfirm={(v) => {
          onChange(v);
          setOpen(false);
        }}
      />
    </View>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: space[3] },
  label: {
    ...type.smallStrong,
    color: c.ink,
    marginBottom: space[1],
  },
  labelReq: { color: c.dangerFg },
  input: {
    ...type.body,
    borderWidth: 1,
    borderColor: c.borderControl,
    borderRadius: radius.sm,
    paddingHorizontal: space[4],
    minHeight: size.controlMobile + 4,
    backgroundColor: c.surface,
    color: c.ink,
  },
  inputFocused: {
    borderColor: c.focusRing,
    borderWidth: 2,
    paddingHorizontal: space[4] - 1,
  },
  flatSwitch: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: size.controlMobile + 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.borderControl,
    backgroundColor: c.surface,
    overflow: 'hidden',
  },
  flatHalf: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[2],
  },
  flatHalfOn: {
    backgroundColor: c.brandBlue,
  },
  flatDivider: {
    width: 1,
    backgroundColor: c.borderControl,
  },
  flatText: {
    ...type.body,
    color: c.inkMuted,
    textAlign: 'center',
  },
  flatTextOn: {
    color: c.inkOnBrand,
    fontFamily: type.bodyStrong.fontFamily,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  chip: {
    borderWidth: 1,
    borderColor: c.borderControl,
    borderRadius: radius.sm,
    paddingHorizontal: space[4],
    minHeight: size.touchMin,
    justifyContent: 'center',
    backgroundColor: c.surface,
  },
  chipOn: {
    backgroundColor: c.brandBlue,
    borderColor: c.brandBlue,
  },
  chipText: {
    ...type.body,
    color: c.ink,
  },
  chipTextOn: { color: c.inkOnBrand, fontFamily: type.bodyStrong.fontFamily },
  listTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: c.borderControl,
    borderRadius: radius.sm,
    paddingHorizontal: space[4],
    minHeight: size.controlMobile + 4,
    backgroundColor: c.surface,
    gap: space[2],
  },
  listTriggerValue: {
    ...type.body,
    flex: 1,
    color: c.ink,
  },
  listTriggerPlaceholder: {
    ...type.body,
    flex: 1,
    color: c.inkSubtle,
  },
  section: {
    marginBottom: space[2],
  },
  sectionTitle: {
    ...type.overline,
    color: c.inkMuted,
    marginTop: space[2],
    marginBottom: space[3],
    paddingBottom: space[2],
    borderBottomWidth: 1,
    borderBottomColor: c.borderSubtle,
  },
});
