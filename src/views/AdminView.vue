<script setup>
import { ref } from 'vue';
import { Settings2, Users, Wrench } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import UsuariosPanel from '../components/admin/UsuariosPanel.vue';
import ConfigPanel from '../components/admin/ConfigPanel.vue';
import MaquinasPanel from '../components/admin/MaquinasPanel.vue';

const tab = ref('usuarios');

const TABS = [
  { id: 'usuarios', label: 'Usuarios', icon: Users },
  { id: 'maquinas', label: 'Maquinas', icon: Wrench },
  { id: 'config', label: 'Configuracion', icon: Settings2 }
];
</script>

<template>
  <AppShell>
    <PageHeader title="Administracion" subtitle="Usuarios, maquinas, roles y parametros del sistema">
      <template #actions>
        <div class="flex overflow-hidden rounded border border-line text-xs font-semibold">
          <button
            v-for="t in TABS"
            :key="t.id"
            class="inline-flex items-center gap-1.5 px-3 py-1.5"
            :class="tab === t.id ? 'bg-navy text-white' : 'bg-white text-muted hover:text-ink'"
            @click="tab = t.id"
          >
            <component :is="t.icon" class="h-3.5 w-3.5" /> {{ t.label }}
          </button>
        </div>
      </template>
    </PageHeader>

    <UsuariosPanel v-if="tab === 'usuarios'" />
    <MaquinasPanel v-else-if="tab === 'maquinas'" />
    <ConfigPanel v-else />
  </AppShell>
</template>
