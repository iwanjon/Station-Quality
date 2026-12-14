import bcrypt
from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from django.urls import reverse

from .models import (
    Availability, Document, Jaringan, LatencyHistory, MetadataXmlPath, Permissions,
    Provinsi, RefreshTokens, RolePermissions, Roles, SequelizeMigration, Stasiun,
    StasiunHistory, Upt, Users,
)


class PrivateAdminTests(TestCase):
    # The production schema is managed by Sequelize. Build its Django mirror
    # in dependency order for these admin integration tests.
    shared_models = (
        Jaringan, Provinsi, Upt, Stasiun, StasiunHistory, Availability, LatencyHistory,
        MetadataXmlPath, Document, SequelizeMigration, Permissions, Roles, Users,
        RolePermissions, RefreshTokens,
    )

    @classmethod
    def setUpClass(cls):
        if connection.vendor != 'sqlite' or not connection.creation.is_in_memory_db(
            connection.settings_dict['NAME']
        ):
            raise RuntimeError('Run these tests with --settings=adminpanel.test_settings.')
        with connection.schema_editor() as schema:
            for model in cls.shared_models:
                schema.create_model(model)
        cls.addClassCleanup(cls.drop_shared_tables)
        super().setUpClass()

    @classmethod
    def drop_shared_tables(cls):
        with connection.schema_editor() as schema:
            for model in reversed(cls.shared_models):
                schema.delete_model(model)

    @classmethod
    def setUpTestData(cls):
        cls.admin_user = get_user_model().objects.create_superuser(username='operator')
        cls.province = Provinsi.objects.create(nama_provinsi='Aceh')
        cls.upt = Upt.objects.create(nama_upt='UPT Aceh')
        cls.network = Jaringan.objects.create(nama_jaringan='Broadband Network')
        cls.station = Stasiun.objects.create(
            kode_stasiun='AAI', net='IA', lokasi='Original location',
            provinsi=cls.province, upt=cls.upt, jaringan=cls.network,
            sensor_broadband='Nanometrics Trillium',
        )
        cls.history = StasiunHistory.objects.create(
            stasiun=cls.station, channel='BHZ', location_code='00', sensor_name='Nanometrics Trillium',
        )
        cls.document = Document.objects.create(
            stasiun=cls.station, file_name='site-report.pdf', file_path='AAI/site-report.pdf',
        )
        cls.migration = SequelizeMigration.objects.create(name='006-slmon-sensors.js')
        cls.role = Roles.objects.create(role_name='Station staff')

    def setUp(self):
        self.client.force_login(self.admin_user)

    def url(self, model, action, obj=None):
        args = [obj.pk] if obj is not None else None
        return reverse(f'admin:db_manager_{model._meta.model_name}_{action}', args=args)

    def test_anonymous_visitors_go_to_django_admin_login(self):
        self.client.logout()
        url = self.url(Stasiun, 'changelist')
        self.assertRedirects(self.client.get(url), f'{reverse("admin:login")}?next={url}')

    def test_bare_root_does_not_redirect_to_admin(self):
        self.assertEqual(self.client.get('/').status_code, 404)

    def test_admin_index_and_shared_changelists(self):
        index = self.client.get(reverse('admin:index'))
        for label in ('Station Quality Administration', 'Stations', 'Dashboard users', 'Station instrument history'):
            self.assertContains(index, label)
        for model in self.shared_models:
            with self.subTest(model=model.__name__):
                self.assertEqual(self.client.get(self.url(model, 'changelist')).status_code, 200)

    def test_station_editor_labels_and_preserves_slmon_value(self):
        url = self.url(Stasiun, 'change', self.station)
        page = self.client.get(url)
        for label in ('Station identity', 'Responsible UPT', 'UPT Aceh', 'Broadband Network',
                      'Broadband sensor (SLMON)', 'Nanometrics Trillium'):
            self.assertContains(page, label)
        self.assertNotContains(page, 'name="sensor_broadband"')

        response = self.client.post(url, {
            'kode_stasiun': 'AAI', 'net': 'IA', 'lokasi': 'Updated location',
            'provinsi': self.province.pk, 'upt': self.upt.pk, 'jaringan': self.network.pk,
            'sensor_broadband': 'Ignored form value',
        })
        self.assertEqual(response.status_code, 302)
        self.station.refresh_from_db()
        self.assertEqual(self.station.lokasi, 'Updated location')
        self.assertEqual(self.station.sensor_broadband, 'Nanometrics Trillium')

    def test_history_search_and_location_code_edit(self):
        results = self.client.get(self.url(StasiunHistory, 'changelist'), {'q': '00'})
        self.assertContains(results, 'FDSN location code')
        self.assertEqual(list(results.context['cl'].result_list), [self.history])
        response = self.client.post(self.url(StasiunHistory, 'change', self.history), {
            'stasiun': self.station.pk, 'channel': 'BHZ', 'location_code': '01',
            'sensor_name': 'Nanometrics Trillium',
        })
        self.assertEqual(response.status_code, 302)
        self.history.refresh_from_db()
        self.assertEqual(self.history.location_code, '01')

    def test_service_managed_records_are_view_only(self):
        for model, obj in ((Document, self.document), (SequelizeMigration, self.migration)):
            with self.subTest(model=model.__name__):
                change_url = self.url(model, 'change', obj)
                self.assertEqual(self.client.get(change_url).status_code, 200)
                self.assertEqual(self.client.post(change_url).status_code, 403)
                self.assertEqual(self.client.get(self.url(model, 'add')).status_code, 403)
                self.assertEqual(self.client.post(self.url(model, 'delete', obj)).status_code, 403)

    def test_dashboard_password_is_hashed_and_blank_edit_keeps_it(self):
        account = {
            'username': 'station-staff', 'email': 'staff@example.com',
            'role': self.role.pk, 'is_active': 1,
        }
        response = self.client.post(self.url(Users, 'add'), {**account, 'password_hash': 'fixture-password'})
        self.assertEqual(response.status_code, 302)
        user = Users.objects.get(username=account['username'])
        saved_hash = user.password_hash
        self.assertTrue(bcrypt.checkpw(b'fixture-password', saved_hash.encode()))

        url = self.url(Users, 'change', user)
        self.assertNotContains(self.client.get(url), saved_hash)
        response = self.client.post(url, {**account, 'password_hash': '', 'email': 'updated@example.com'})
        self.assertEqual(response.status_code, 302)
        user.refresh_from_db()
        self.assertEqual(user.email, 'updated@example.com')
        self.assertEqual(user.password_hash, saved_hash)

        response = self.client.post(url, {**account, 'password_hash': 'new-fixture-password'})
        self.assertEqual(response.status_code, 302)
        user.refresh_from_db()
        self.assertTrue(bcrypt.checkpw(b'new-fixture-password', user.password_hash.encode()))
