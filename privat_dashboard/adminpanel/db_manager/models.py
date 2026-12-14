# This is an auto-generated Django model module.
# You'll have to do the following manually to clean this up:
#   * Rearrange models' order
#   * Make sure each model has one field with primary_key=True
#   * Make sure each ForeignKey and OneToOneField has `on_delete` set to the desired behavior
#   * Remove `managed = False` lines if you wish to allow Django to create, modify, and delete the table
# Feel free to rename the models, but don't rename db_table values or field names.
from django.db import models
from django.db.models.functions import Now


class AuthGroup(models.Model):
    name = models.CharField(unique=True, max_length=150)

    class Meta:
        managed = False
        db_table = 'auth_group'


class AuthGroupPermissions(models.Model):
    id = models.BigAutoField(primary_key=True)
    group = models.ForeignKey(AuthGroup, models.DO_NOTHING)
    permission = models.ForeignKey('AuthPermission', models.DO_NOTHING)

    class Meta:
        managed = False
        db_table = 'auth_group_permissions'
        unique_together = (('group', 'permission'),)


class AuthPermission(models.Model):
    name = models.CharField(max_length=255)
    content_type = models.ForeignKey('DjangoContentType', models.DO_NOTHING)
    codename = models.CharField(max_length=100)

    class Meta:
        managed = False
        db_table = 'auth_permission'
        unique_together = (('content_type', 'codename'),)


class AuthUser(models.Model):
    password = models.CharField(max_length=128)
    last_login = models.DateTimeField(blank=True, null=True)
    is_superuser = models.IntegerField()
    username = models.CharField(unique=True, max_length=150)
    first_name = models.CharField(max_length=150)
    last_name = models.CharField(max_length=150)
    email = models.CharField(max_length=254)
    is_staff = models.IntegerField()
    is_active = models.IntegerField()
    date_joined = models.DateTimeField()

    class Meta:
        managed = False
        db_table = 'auth_user'


class AuthUserGroups(models.Model):
    id = models.BigAutoField(primary_key=True)
    user = models.ForeignKey(AuthUser, models.DO_NOTHING)
    group = models.ForeignKey(AuthGroup, models.DO_NOTHING)

    class Meta:
        managed = False
        db_table = 'auth_user_groups'
        unique_together = (('user', 'group'),)


class AuthUserUserPermissions(models.Model):
    id = models.BigAutoField(primary_key=True)
    user = models.ForeignKey(AuthUser, models.DO_NOTHING)
    permission = models.ForeignKey(AuthPermission, models.DO_NOTHING)

    class Meta:
        managed = False
        db_table = 'auth_user_user_permissions'
        unique_together = (('user', 'permission'),)


class Availability(models.Model):
    availability_id = models.AutoField(primary_key=True, verbose_name='Record ID')
    stasiun = models.ForeignKey('Stasiun', models.DO_NOTHING, blank=True, null=True, verbose_name='Station')
    tanggal = models.DateTimeField(blank=True, null=True, verbose_name='Date')
    nilai_availability = models.FloatField(
        blank=True, null=True,
        verbose_name='Availability (%)',
        help_text='Percentage from 0 to 100. Leave blank when no value was recorded.',
    )

    class Meta:
        verbose_name = 'Daily availability record'
        verbose_name_plural = 'Daily availability'
        managed = False
        db_table = 'availability'


class DjangoAdminLog(models.Model):
    action_time = models.DateTimeField()
    object_id = models.TextField(blank=True, null=True)
    object_repr = models.CharField(max_length=200)
    action_flag = models.PositiveSmallIntegerField()
    change_message = models.TextField()
    content_type = models.ForeignKey('DjangoContentType', models.DO_NOTHING, blank=True, null=True)
    user = models.ForeignKey(AuthUser, models.DO_NOTHING)

    class Meta:
        managed = False
        db_table = 'django_admin_log'


class DjangoContentType(models.Model):
    app_label = models.CharField(max_length=100)
    model = models.CharField(max_length=100)

    class Meta:
        managed = False
        db_table = 'django_content_type'
        unique_together = (('app_label', 'model'),)


class DjangoMigrations(models.Model):
    id = models.BigAutoField(primary_key=True)
    app = models.CharField(max_length=255)
    name = models.CharField(max_length=255)
    applied = models.DateTimeField()

    class Meta:
        managed = False
        db_table = 'django_migrations'


class DjangoSession(models.Model):
    session_key = models.CharField(primary_key=True, max_length=40)
    session_data = models.TextField()
    expire_date = models.DateTimeField()

    class Meta:
        managed = False
        db_table = 'django_session'


class Jaringan(models.Model):
    jaringan_id = models.AutoField(primary_key=True, verbose_name='Network group ID')
    nama_jaringan = models.TextField(verbose_name='Network group name')

    def __str__(self):
        return self.nama_jaringan

    class Meta:
        verbose_name = 'Network group'
        verbose_name_plural = 'Network groups'
        managed = False
        db_table = 'jaringan'


class LatencyHistory(models.Model):
    id = models.BigAutoField(primary_key=True, verbose_name='Snapshot ID')
    sta = models.CharField(max_length=10, verbose_name='Station code')
    ipaddr = models.CharField(max_length=45, blank=True, null=True, verbose_name='IP address')
    net = models.CharField(max_length=10, blank=True, null=True, verbose_name='FDSN network code')
    time_from_api = models.DateTimeField(blank=True, null=True, verbose_name='SLMON timestamp')
    latency1 = models.IntegerField(blank=True, null=True, verbose_name='Channel 1 latency (seconds)')
    latency2 = models.IntegerField(blank=True, null=True, verbose_name='Channel 2 latency (seconds)')
    latency3 = models.IntegerField(blank=True, null=True, verbose_name='Channel 3 latency (seconds)')
    latency4 = models.IntegerField(blank=True, null=True, verbose_name='Channel 4 latency (seconds)')
    latency5 = models.IntegerField(blank=True, null=True, verbose_name='Channel 5 latency (seconds)')
    latency6 = models.IntegerField(blank=True, null=True, verbose_name='Channel 6 latency (seconds)')
    ch1 = models.CharField(max_length=10, blank=True, null=True, verbose_name='Channel 1')
    ch2 = models.CharField(max_length=10, blank=True, null=True, verbose_name='Channel 2')
    ch3 = models.CharField(max_length=10, blank=True, null=True, verbose_name='Channel 3')
    ch4 = models.CharField(max_length=10, blank=True, null=True, verbose_name='Channel 4')
    ch5 = models.CharField(max_length=10, blank=True, null=True, verbose_name='Channel 5')
    ch6 = models.CharField(max_length=10, blank=True, null=True, verbose_name='Channel 6')
    location = models.CharField(max_length=255, blank=True, null=True, verbose_name='Location')
    provin = models.CharField(max_length=50, blank=True, null=True, verbose_name='Province')
    uptbmkg = models.CharField(max_length=100, blank=True, null=True, verbose_name='Responsible UPT')
    longitude = models.DecimalField(max_digits=10, decimal_places=6, blank=True, null=True)
    latitude = models.DecimalField(max_digits=10, decimal_places=6, blank=True, null=True)
    recorded_at = models.DateTimeField(blank=True, null=True, verbose_name='Recorded at')

    class Meta:
        verbose_name = 'Latency snapshot'
        verbose_name_plural = 'Latency history'
        managed = False
        db_table = 'latency_history'


class MetadataXmlPath(models.Model):
    id = models.AutoField(primary_key=True)
    path = models.TextField(
        verbose_name='StationXML URL template',
        help_text='The history service uses this template to locate StationXML. Changing the source can cause a full rebuild of station history and response plots.',
    )
    updated_at = models.DateTimeField(db_default=Now(), verbose_name='Last updated')

    class Meta:
        verbose_name = 'StationXML source'
        verbose_name_plural = 'StationXML sources'
        managed = False
        db_table = 'metadata_XML_path'


class Migrations(models.Model):
    filename = models.CharField(unique=True, max_length=255)
    executed_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        managed = False
        db_table = 'migrations'


class SequelizeMigration(models.Model):
    name = models.CharField(max_length=255, primary_key=True, verbose_name='Migration filename')

    class Meta:
        verbose_name = 'Database migration'
        verbose_name_plural = 'Database migrations'
        managed = False
        db_table = 'SequelizeMeta'


class Permissions(models.Model):
    permission_id = models.AutoField(primary_key=True, verbose_name='Permission ID')
    permission_name = models.CharField(unique=True, max_length=50, verbose_name='Permission name')
    description = models.CharField(max_length=255, blank=True, null=True)

    def __str__(self):
        return self.permission_name

    class Meta:
        verbose_name = 'API permission'
        verbose_name_plural = 'API permissions'
        managed = False
        db_table = 'permissions'


class Provinsi(models.Model):
    provinsi_id = models.AutoField(primary_key=True, verbose_name='Province ID')
    nama_provinsi = models.CharField(max_length=32, verbose_name='Province name')

    def __str__(self):
        return self.nama_provinsi

    class Meta:
        verbose_name = 'Province'
        verbose_name_plural = 'Provinces'
        managed = False
        db_table = 'provinsi'


class RefreshTokens(models.Model):
    token_id = models.AutoField(primary_key=True, verbose_name='Session ID')
    user = models.ForeignKey('Users', models.DO_NOTHING, verbose_name='Dashboard user')
    token = models.CharField(unique=True, max_length=255, verbose_name='Session ID hash')
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        verbose_name = 'Dashboard session'
        verbose_name_plural = 'Dashboard sessions'
        managed = False
        db_table = 'refresh_tokens'


class RolePermissions(models.Model):
    id = models.AutoField(primary_key=True)
    role = models.ForeignKey('Roles', models.DO_NOTHING)
    permission = models.ForeignKey(Permissions, models.DO_NOTHING)

    class Meta:
        verbose_name = 'Role permission assignment'
        verbose_name_plural = 'Role permission assignments'
        managed = False
        db_table = 'role_permissions'


class Roles(models.Model):
    role_id = models.AutoField(primary_key=True, verbose_name='Role ID')
    role_name = models.CharField(unique=True, max_length=50, verbose_name='Role name')
    description = models.CharField(max_length=255, blank=True, null=True)

    def __str__(self):
        return self.role_name

    class Meta:
        verbose_name = 'Dashboard role'
        verbose_name_plural = 'Dashboard roles'
        managed = False
        db_table = 'roles'


class Seeders(models.Model):
    filename = models.CharField(unique=True, max_length=255)
    executed_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        managed = False
        db_table = 'seeders'


class Stasiun(models.Model):
    stasiun_id = models.AutoField(primary_key=True, verbose_name='Station ID')
    net = models.CharField(
        max_length=2, blank=True, null=True,
        verbose_name='FDSN network code',
        help_text='FDSN network identifier, for example IA or II.',
    )
    kode_stasiun = models.CharField(unique=True, max_length=8, verbose_name='Station code')
    lintang = models.FloatField(blank=True, null=True, verbose_name='Latitude (degrees)')
    bujur = models.FloatField(blank=True, null=True, verbose_name='Longitude (degrees)')
    elevasi = models.FloatField(blank=True, null=True, verbose_name='Elevation (m)')
    lokasi = models.TextField(blank=True, null=True, verbose_name='Location')
    provinsi = models.ForeignKey(Provinsi, models.DO_NOTHING, blank=True, null=True, verbose_name='Province')
    upt = models.ForeignKey('Upt', models.DO_NOTHING, blank=True, null=True, verbose_name='Responsible UPT')
    status = models.CharField(
        max_length=10, blank=True, null=True,
        verbose_name='Operational status',
        help_text='Values used by the dashboard: aktif, nonaktif, dismantled.',
    )
    tahun_instalasi = models.IntegerField(blank=True, null=True, verbose_name='Installation year')
    jaringan = models.ForeignKey(Jaringan, models.DO_NOTHING, blank=True, null=True, verbose_name='Network group')
    prioritas = models.CharField(
        max_length=5, blank=True, null=True,
        verbose_name='Priority',
        help_text='Typical values: P1, P2, P3.',
    )
    keterangan = models.TextField(blank=True, null=True, verbose_name='Notes')
    accelerometer = models.CharField(
        max_length=20, blank=True, null=True,
        verbose_name='Accelerometer installation status',
        help_text='Installation status, usually installed or not_installed. The SLMON sensor model appears separately.',
    )
    digitizer_komunikasi = models.TextField(blank=True, null=True, verbose_name='Digitizer / communication equipment')
    sensor_broadband = models.CharField(
        max_length=255, blank=True, null=True, editable=False,
        verbose_name='Broadband sensor (SLMON)',
        help_text='Updated from the SLMON feed.',
    )
    sensor_accelerometer = models.CharField(
        max_length=255, blank=True, null=True, editable=False,
        verbose_name='Accelerometer sensor (SLMON)',
        help_text='Updated from the SLMON feed.',
    )
    tipe_shelter = models.CharField(max_length=10, blank=True, null=True, verbose_name='Shelter type')
    lokasi_shelter = models.CharField(max_length=30, blank=True, null=True, verbose_name='Shelter location')
    penjaga_shelter = models.CharField(max_length=10, blank=True, null=True, verbose_name='Shelter guard')
    kondisi_shelter = models.TextField(blank=True, null=True, verbose_name='Shelter condition')
    assets_shelter = models.TextField(blank=True, null=True, verbose_name='Shelter assets')
    access_shelter = models.TextField(blank=True, null=True, verbose_name='Shelter access')
    photo_shelter = models.TextField(blank=True, null=True, verbose_name='Shelter photo filename')
    penggantian_terakhir_alat = models.DateTimeField(blank=True, null=True, verbose_name='Last equipment replacement')
    updated_at = models.DateTimeField(blank=True, null=True, editable=False, db_default=Now(), verbose_name='Last updated')

    def __str__(self):
        return self.kode_stasiun

    class Meta:
        verbose_name = 'Station'
        verbose_name_plural = 'Stations'
        managed = False
        db_table = 'stasiun'


class StasiunHistory(models.Model):
    history_id = models.AutoField(primary_key=True, verbose_name='History ID')
    stasiun = models.ForeignKey(Stasiun, models.DO_NOTHING, blank=True, null=True, verbose_name='Station')
    status = models.IntegerField(
        blank=True, null=True,
        verbose_name='Stored status flag',
        help_text='Stored by the history service. The dashboard determines whether an instrument is in use from its end date.',
    )
    channel = models.CharField(max_length=10, blank=True, null=True, verbose_name='FDSN channel code')
    location_code = models.CharField(
        max_length=8, blank=True, null=True,
        verbose_name='FDSN location code',
        help_text='Identifies an instrument location at a station, for example 00 or 10. Leave blank when there is no location code.',
    )
    sensor_name = models.TextField(blank=True, null=True)
    digitizer_name = models.TextField(blank=True, null=True)
    total_gain = models.BigIntegerField(blank=True, null=True)
    input_unit = models.CharField(max_length=10, blank=True, null=True)
    start_date = models.DateTimeField(blank=True, null=True, verbose_name='Start date (UTC)')
    end_date = models.DateTimeField(
        blank=True, null=True,
        verbose_name='End date (UTC)',
        help_text='Leave blank if the instrument has no scheduled end date.',
    )
    latitude = models.FloatField(blank=True, null=True, verbose_name='Latitude (degrees)')
    longitude = models.FloatField(blank=True, null=True, verbose_name='Longitude (degrees)')
    elevation = models.FloatField(blank=True, null=True, verbose_name='Elevation (m)')
    sampling_rate = models.FloatField(blank=True, null=True, verbose_name='Sampling rate (Hz)')
    paz = models.JSONField(blank=True, null=True, verbose_name='Poles and zeros (JSON)')
    response_path = models.TextField(blank=True, null=True, verbose_name='Response plot path')
    created_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        verbose_name = 'Station instrument history record'
        verbose_name_plural = 'Station instrument history'
        managed = False
        db_table = 'stasiun_history'


class Document(models.Model):
    document_id = models.AutoField(primary_key=True, verbose_name='Document ID')
    stasiun = models.ForeignKey(Stasiun, models.DO_NOTHING, verbose_name='Station')
    file_name = models.CharField(max_length=255)
    description = models.TextField(blank=True, null=True)
    file_path = models.CharField(max_length=500, verbose_name='Storage path')
    uploaded_at = models.DateTimeField(db_default=Now())

    class Meta:
        verbose_name = 'Station document'
        verbose_name_plural = 'Station documents'
        managed = False
        db_table = 'documents'
        unique_together = (('stasiun', 'file_name'),)

    def __str__(self):
        return self.file_name


class Upt(models.Model):
    upt_id = models.AutoField(primary_key=True, verbose_name='UPT ID')
    nama_upt = models.TextField(verbose_name='UPT name')
    status = models.IntegerField(blank=True, null=True, verbose_name='UPT status')

    def __str__(self):
        return self.nama_upt

    class Meta:
        verbose_name = 'Technical operating unit (UPT)'
        verbose_name_plural = 'Technical operating units (UPT)'
        managed = False
        db_table = 'upt'


class Users(models.Model):
    user_id = models.AutoField(primary_key=True, verbose_name='User ID')
    username = models.CharField(unique=True, max_length=50)
    email = models.CharField(unique=True, max_length=100)
    password_hash = models.CharField(max_length=255)
    role = models.ForeignKey(Roles, models.DO_NOTHING, blank=True, null=True)
    upt = models.ForeignKey(Upt, models.DO_NOTHING, blank=True, null=True, verbose_name='Responsible UPT')
    is_active = models.IntegerField(
        blank=True, null=True,
        verbose_name='Login enabled',
        help_text='Use 1 to allow dashboard login or 0 to disable it.',
    )
    created_at = models.DateTimeField(blank=True, null=True)
    updated_at = models.DateTimeField(blank=True, null=True, verbose_name='Last updated')
    status = models.IntegerField(
        blank=True, null=True,
        verbose_name='Legacy status flag',
        help_text='Legacy database field. Dashboard login is controlled by Login enabled.',
    )

    def __str__(self):
        return self.username

    class Meta:
        verbose_name = 'Dashboard user'
        verbose_name_plural = 'Dashboard users'
        managed = False
        db_table = 'users'
