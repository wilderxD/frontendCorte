import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '../stores/auth';

const routes = [
  {
    path: '/login',
    name: 'login',
    component: () => import('../views/LoginView.vue'),
    meta: { public: true, title: 'Ingresar' }
  },
  {
    path: '/cambiar-password',
    name: 'cambiarPassword',
    component: () => import('../views/CambioPasswordView.vue'),
    meta: { title: 'Cambiar contrasena' }
  },
  {
    path: '/',
    name: 'dashboard',
    component: () => import('../views/DashboardView.vue'),
    meta: { perm: 'dashboard.get', title: 'Panel de control' }
  },
  {
    path: '/bloques',
    name: 'bloques',
    component: () => import('../views/BloquesView.vue'),
    meta: { perm: 'bloques.list', title: 'Bloques de espuma' }
  },
  {
    path: '/bloques/:id',
    name: 'bloqueDetalle',
    component: () => import('../views/BloqueDetalleView.vue'),
    meta: { perm: 'bloques.get', title: 'Detalle de bloque' }
  },
  {
    path: '/planificador',
    name: 'planificador',
    component: () => import('../views/PlanificadorView.vue'),
    meta: { perm: 'precorte.previsualizar', title: 'Planificador de precorte' }
  },
  {
    path: '/precorte/:idBloque',
    name: 'precorte',
    component: () => import('../views/PrecorteView.vue'),
    meta: { perm: 'precorte.previsualizar', title: 'Planificador de precorte' }
  },
  {
    path: '/tacos',
    name: 'tacos',
    component: () => import('../views/TacosView.vue'),
    meta: { perm: 'tacos.list', title: 'Inventario de tacos' }
  },
  {
    path: '/terminal',
    name: 'terminal',
    component: () => import('../views/TerminalView.vue'),
    meta: { perm: 'ordenes.cola', title: 'Terminal de planta' }
  },
  {
    path: '/sierra/:idOrden',
    name: 'sierra',
    component: () => import('../views/SierraView.vue'),
    meta: { perm: 'ordenes.get', title: 'Orden de corte' }
  },
  {
    path: '/pedidos',
    name: 'pedidos',
    component: () => import('../views/PedidosView.vue'),
    meta: { perm: 'pedidos.list', title: 'Pedidos pendientes' }
  },
  {
    path: '/historial',
    name: 'historial',
    component: () => import('../views/HistorialView.vue'),
    meta: { perm: 'ordenes.list', roles: ['ADMIN', 'JEFE', 'CONSULTA'], title: 'Historial de cortes' }
  },
  {
    path: '/mis-cortes',
    name: 'misCortes',
    component: () => import('../views/MisCortesView.vue'),
    meta: { perm: 'ordenes.list', roles: ['OPERARIO'], title: 'Mis cortes' }
  },
  {
    path: '/por-entregar',
    name: 'porEntregar',
    component: () => import('../views/PorEntregarView.vue'),
    meta: { perm: 'ordenes.cerrar', title: 'Por entregar' }
  },
  {
    path: '/importar',
    name: 'importar',
    component: () => import('../views/ImportarView.vue'),
    meta: { perm: 'pedidos.importar', title: 'Importar pedidos' }
  },
  {
    path: '/balance',
    name: 'balance',
    component: () => import('../views/BalanceView.vue'),
    meta: { perm: 'balance.get', title: 'Mermas y balance' }
  },
  {
    path: '/balance/:id',
    name: 'balanceDetalle',
    component: () => import('../views/BalanceView.vue'),
    meta: { perm: 'balance.get', title: 'Balance de bloque' }
  },
  {
    path: '/rendimientos',
    name: 'rendimientos',
    component: () => import('../views/RendimientosView.vue'),
    meta: { perm: 'rendimientos.list', title: 'Rendimientos empiricos' }
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('../views/AdminView.vue'),
    meta: { perm: 'admin.usuarios.list', title: 'Administracion' }
  },
  {
    path: '/perfil',
    name: 'perfil',
    component: () => import('../views/PerfilView.vue'),
    meta: { title: 'Mi cuenta' }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'notFound',
    component: () => import('../views/NotFoundView.vue'),
    meta: { title: 'No encontrado' }
  }
];

export function homePath(auth) {
  if (auth.can('dashboard.get')) return '/';
  if (auth.can('ordenes.cola')) return '/terminal';
  if (auth.can('tacos.list')) return '/tacos';
  if (auth.can('balance.get')) return '/balance';
  return '/perfil';
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL || '/'),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition;
    if (to.path === from.path) return false;
    return { top: 0 };
  }
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!auth.ready) await auth.bootstrap();

  if (to.meta.public) {
    if (auth.isAuth) return auth.mustChange ? '/cambiar-password' : homePath(auth);
    return true;
  }

  if (!auth.isAuth) {
    return {
      path: '/login',
      query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : {}
    };
  }

  if (auth.mustChange && to.name !== 'cambiarPassword') {
    return { path: '/cambiar-password' };
  }

  if (to.meta.perm && !auth.can(to.meta.perm)) {
    const home = homePath(auth);
    if (home === to.path) return true;
    return { path: home, query: { denied: to.fullPath } };
  }

  if (Array.isArray(to.meta.roles) && !to.meta.roles.includes(auth.rol)) {
    const home = homePath(auth);
    if (home === to.path) return true;
    return { path: home, query: { denied: to.fullPath } };
  }

  return true;
});

router.afterEach((to) => {
  const base = 'EspumaControl Pro';
  document.title = to.meta.title ? `${to.meta.title} · ${base}` : base;
});

export default router;
